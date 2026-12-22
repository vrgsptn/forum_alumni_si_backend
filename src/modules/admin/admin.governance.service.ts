import {
  AcademicStatus,
  AccountStatus,
  ChangeRequestStatus,
  ChangeRequestType,
  ModerationStatus,
  Prisma,
  ReportStatus,
  Role,
  VerificationStatus,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { isSuperAdminRole } from "../../config/permissions";
import { recordAuditLog } from "../../utils/audit";
import {
  sendChangeRequestReviewedEmail,
  sendRegistrationApprovedEmail,
  sendRegistrationNeedsRevisionEmail,
  sendRegistrationRejectedEmail,
  sendRegistrationUnderReviewEmail,
} from "../../utils/mailer";
import { AppError } from "../../utils/response";
import {
  authorSummarySelect,
  serializeEvent,
  serializeJobPosting,
  serializeProfileChangeRequest,
  serializeRegistrationHistory,
  serializeThread,
  serializeUserReport,
} from "../../utils/serializers";
import { sanitizeAdminUser } from "../../utils/userSerializer";
import type {
  AdminChangeRequestsQueryInput,
  AdminRegistrationsQueryInput,
  AdminReportsQueryInput,
  ModerateJobInput,
  ModerationJobsQueryInput,
  ReviewChangeRequestInput,
  ReviewReportInput,
  UpdateRegistrationNoteInput,
  UpdateRegistrationStatusInput,
} from "./admin.schema";

export async function listRegistrations(query: AdminRegistrationsQueryInput) {
  const andFilters: Prisma.UserWhereInput[] = [];

  if (query.status) {
    andFilters.push({ verificationStatus: query.status });
  }
  if (query.studyProgram && query.studyProgram.trim().length > 0) {
    andFilters.push({
      studyProgram: { contains: query.studyProgram.trim(), mode: "insensitive" },
    });
  }
  if (query.graduationYear !== undefined) {
    andFilters.push({ graduationYear: query.graduationYear });
  }
  if (query.dateFrom || query.dateTo) {
    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (query.dateFrom) {
      createdAtFilter.gte = new Date(query.dateFrom);
    }
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      end.setHours(23, 59, 59, 999);
      createdAtFilter.lte = end;
    }
    andFilters.push({ createdAt: createdAtFilter });
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { fullName: { contains: q, mode: "insensitive" } },
        { nim: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { university: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.UserWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};
  const skip = (query.page - 1) * query.limit;

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: users.map((u) => sanitizeAdminUser(u)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getRegistrationDetail(userId: string) {
  const [user, histories] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.registrationStatusHistory.findMany({
      where: { userId },
      include: {
        changedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  return {
    user: sanitizeAdminUser(user),
    history: histories.map((h) =>
      serializeRegistrationHistory(h, { includeInternalNote: true })
    ),
  };
}

export async function updateRegistrationStatus(
  userId: string,
  actor: User,
  input: UpdateRegistrationStatusInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
  });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const isApproved = input.status === VerificationStatus.APPROVED;
  const reasonText = input.reason ?? null;

  let notifTitle = "Pembaruan Status Verifikasi";
  let notifDetail = `Status verifikasi akun Anda diperbarui menjadi ${input.status}.`;
  if (input.status === VerificationStatus.UNDER_REVIEW) {
    notifTitle = "Verifikasi Akun Sedang Ditinjau";
    notifDetail =
      "Berkas pendaftaran Anda sedang ditinjau oleh tim verifikator program studi.";
  } else if (input.status === VerificationStatus.NEEDS_REVISION) {
    notifTitle = "Verifikasi Membutuhkan Revisi";
    notifDetail = `Silakan perbarui data/dokumen verifikasi Anda: ${reasonText}`;
  } else if (input.status === VerificationStatus.APPROVED) {
    notifTitle = "Verifikasi Akun Disetujui";
    notifDetail =
      "Selamat! Akun mahasiswa/alumni Anda telah diverifikasi oleh administrator.";
  } else if (input.status === VerificationStatus.REJECTED) {
    notifTitle = "Verifikasi Akun Ditolak";
    notifDetail = `Verifikasi dokumen Anda ditolak: ${reasonText}`;
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        verificationStatus: input.status,
        isVerified: isApproved,
        verificationNote: reasonText,
        ...(input.internalNote !== undefined
          ? { internalAdminNote: input.internalNote }
          : {}),
        ...(isApproved && !existing.emailVerifiedAt
          ? { emailVerifiedAt: new Date() }
          : {}),
      },
    });

    await tx.registrationStatusHistory.create({
      data: {
        userId: user.id,
        fromStatus: existing.verificationStatus,
        toStatus: input.status,
        changedById: actor.id,
        reason: reasonText,
        internalNote: input.internalNote ?? null,
      },
    });

    await tx.notification.create({
      data: {
        userId: user.id,
        title: notifTitle,
        detail: notifDetail,
        linkUrl: "/profil",
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "REGISTRATION_STATUS_CHANGED",
        targetType: "USER",
        targetId: user.id,
        summary: `Status verifikasi ${user.fullName} (${user.nim}) diubah dari ${existing.verificationStatus} ke ${input.status}.`,
        metadata: {
          fromStatus: existing.verificationStatus,
          toStatus: input.status,
          reason: reasonText,
        },
        ipAddress,
      },
      tx
    );

    return user;
  });

  if (input.status === VerificationStatus.UNDER_REVIEW) {
    await sendRegistrationUnderReviewEmail({
      to: updated.email,
      fullName: updated.fullName,
      note: reasonText,
    });
  } else if (input.status === VerificationStatus.NEEDS_REVISION) {
    await sendRegistrationNeedsRevisionEmail({
      to: updated.email,
      fullName: updated.fullName,
      reason: reasonText ?? "Mohon lengkapi kembali dokumen verifikasi Anda.",
    });
  } else if (input.status === VerificationStatus.APPROVED) {
    await sendRegistrationApprovedEmail({
      to: updated.email,
      fullName: updated.fullName,
    });
  } else if (input.status === VerificationStatus.REJECTED) {
    await sendRegistrationRejectedEmail({
      to: updated.email,
      fullName: updated.fullName,
      reason: reasonText ?? "Dokumen verifikasi tidak memenuhi persyaratan.",
    });
  }

  return sanitizeAdminUser(updated);
}

export async function updateRegistrationInternalNote(
  userId: string,
  actor: User,
  input: UpdateRegistrationNoteInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id: userId },
      data: {
        internalAdminNote: input.internalAdminNote ?? null,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "REGISTRATION_INTERNAL_NOTE_UPDATED",
        targetType: "USER",
        targetId: userId,
        summary: `Catatan internal admin untuk ${saved.fullName} (${saved.nim}) diperbarui.`,
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return sanitizeAdminUser(updated);
}

export async function listAdminChangeRequests(
  query: AdminChangeRequestsQueryInput
) {
  const where: Prisma.ProfileChangeRequestWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.type) where.type = query.type;

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.profileChangeRequest.count({ where }),
    prisma.profileChangeRequest.findMany({
      where,
      include: {
        user: {
          select: {
            ...authorSummarySelect,
            email: true,
          },
        },
        reviewedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: rows.map(serializeProfileChangeRequest),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

function buildAllowListedUserUpdatesFromPayload(
  rawPayload: Prisma.JsonValue
): Prisma.UserUpdateInput {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return {};
  }
  const src = rawPayload as Record<string, unknown>;
  const data: Prisma.UserUpdateInput = {};

  if (typeof src.fullName === "string" && src.fullName.trim().length >= 2) {
    data.fullName = src.fullName.trim().slice(0, 120);
  }
  if (typeof src.nim === "string" && /^\d{8,14}$/.test(src.nim.trim())) {
    data.nim = src.nim.trim();
  }
  if (src.cohortYear !== undefined && src.cohortYear !== null) {
    const num = Number(src.cohortYear);
    if (Number.isInteger(num) && num >= 1990 && num <= 2035) {
      data.cohortYear = num;
    }
  }
  if (src.graduationYear !== undefined) {
    if (src.graduationYear === null || src.graduationYear === "") {
      data.graduationYear = null;
    } else {
      const num = Number(src.graduationYear);
      if (Number.isInteger(num) && num >= 1990 && num <= 2040) {
        data.graduationYear = num;
      }
    }
  }
  if (typeof src.university === "string" && src.university.trim().length >= 2) {
    data.university = src.university.trim().slice(0, 120);
  }
  if (typeof src.faculty === "string" && src.faculty.trim().length >= 2) {
    data.faculty = src.faculty.trim().slice(0, 120);
  }
  if (typeof src.studyProgram === "string" && src.studyProgram.trim().length >= 2) {
    data.studyProgram = src.studyProgram.trim().slice(0, 120);
  }
  if (src.concentration !== undefined) {
    data.concentration =
      typeof src.concentration === "string" && src.concentration.trim()
        ? src.concentration.trim().slice(0, 120)
        : null;
  }
  if (
    src.academicStatus === AcademicStatus.STUDENT ||
    src.academicStatus === AcademicStatus.ALUMNI
  ) {
    data.academicStatus = src.academicStatus;
  }
  if (src.roleTitle !== undefined) {
    data.roleTitle =
      typeof src.roleTitle === "string" && src.roleTitle.trim()
        ? src.roleTitle.trim().slice(0, 120)
        : null;
  }
  if (src.company !== undefined) {
    data.company =
      typeof src.company === "string" && src.company.trim()
        ? src.company.trim().slice(0, 120)
        : null;
  }
  if (src.bio !== undefined) {
    data.bio =
      typeof src.bio === "string" && src.bio.trim()
        ? src.bio.trim().slice(0, 1000)
        : null;
  }
  if (src.phone !== undefined) {
    data.phone =
      typeof src.phone === "string" && src.phone.trim()
        ? src.phone.trim().slice(0, 30)
        : null;
  }
  if (src.linkedinUrl !== undefined) {
    data.linkedinUrl =
      typeof src.linkedinUrl === "string" && src.linkedinUrl.trim()
        ? src.linkedinUrl.trim().slice(0, 255)
        : null;
  }
  if (src.city !== undefined) {
    data.city =
      typeof src.city === "string" && src.city.trim()
        ? src.city.trim().slice(0, 100)
        : null;
  }

  return data;
}

export async function reviewChangeRequest(
  requestId: string,
  actor: User,
  input: ReviewChangeRequestInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.profileChangeRequest.findUnique({
    where: { id: requestId },
    include: {
      user: true,
    },
  });
  if (!existing) {
    throw new AppError(
      404,
      "CHANGE_REQUEST_NOT_FOUND",
      "Pengajuan perubahan data tidak ditemukan."
    );
  }

  const nextStatus = input.decision as ChangeRequestStatus;
  const reviewNote = input.reviewNote ?? null;

  const updated = await prisma.$transaction(async (tx) => {
    if (input.decision === ChangeRequestStatus.APPROVED) {
      if (
        existing.type === ChangeRequestType.PROFILE_UPDATE ||
        existing.type === ChangeRequestType.ACADEMIC_CORRECTION
      ) {
        const userUpdates = buildAllowListedUserUpdatesFromPayload(existing.payload);
        if (
          typeof userUpdates.nim === "string" &&
          userUpdates.nim !== existing.user.nim
        ) {
          const dupNim = await tx.user.findUnique({
            where: { nim: userUpdates.nim },
            select: { id: true },
          });
          if (dupNim && dupNim.id !== existing.userId) {
            throw new AppError(
              409,
              "NIM_EXISTS",
              "NIM pada pengajuan koreksi sudah digunakan akun lain."
            );
          }
        }
        if (Object.keys(userUpdates).length > 0) {
          await tx.user.update({
            where: { id: existing.userId },
            data: userUpdates,
          });
        }
      } else if (existing.type === ChangeRequestType.ACCOUNT_DELETION) {
        if (
          isSuperAdminRole(existing.user.role) &&
          existing.user.accountStatus === AccountStatus.ACTIVE &&
          existing.user.isActive
        ) {
          const remainingSuperAdmins = await tx.user.count({
            where: {
              id: { not: existing.userId },
              role: { in: [Role.SUPER_ADMIN, Role.ADMIN] },
              accountStatus: AccountStatus.ACTIVE,
              isActive: true,
            },
          });
          if (remainingSuperAdmins === 0) {
            throw new AppError(
              400,
              "LAST_SUPER_ADMIN",
              "Tidak dapat menonaktifkan Super Admin aktif terakhir."
            );
          }
        }
        await tx.user.update({
          where: { id: existing.userId },
          data: {
            accountStatus: AccountStatus.INACTIVE,
            isActive: false,
          },
        });
        await tx.session.deleteMany({
          where: { userId: existing.userId },
        });
      }
    }

    const savedReq = await tx.profileChangeRequest.update({
      where: { id: requestId },
      data: {
        status: nextStatus,
        reviewedById: actor.id,
        reviewNote,
        reviewedAt: new Date(),
      },
      include: {
        user: {
          select: {
            ...authorSummarySelect,
            email: true,
          },
        },
        reviewedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    });

    const notifTitle =
      input.decision === ChangeRequestStatus.APPROVED
        ? "Pengajuan Perubahan Data Disetujui"
        : input.decision === ChangeRequestStatus.REJECTED
          ? "Pengajuan Perubahan Data Ditolak"
          : "Pengajuan Perubahan Data Sedang Ditinjau";

    await tx.notification.create({
      data: {
        userId: existing.userId,
        title: notifTitle,
        detail: reviewNote
          ? `Pengajuan ${existing.type} Anda berstatus ${nextStatus}: ${reviewNote}`
          : `Pengajuan ${existing.type} Anda telah diperbarui menjadi ${nextStatus}.`,
        linkUrl: "/profil",
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "CHANGE_REQUEST_REVIEWED",
        targetType: "CHANGE_REQUEST",
        targetId: savedReq.id,
        summary: `Pengajuan ${existing.type} milik ${existing.user.fullName} diputuskan ${nextStatus}.`,
        metadata: {
          type: existing.type,
          decision: nextStatus,
          reviewNote,
        },
        ipAddress,
      },
      tx
    );

    return savedReq;
  });

  if (
    input.decision === ChangeRequestStatus.APPROVED ||
    input.decision === ChangeRequestStatus.REJECTED
  ) {
    await sendChangeRequestReviewedEmail({
      to: existing.user.email,
      fullName: existing.user.fullName,
      requestType: existing.type,
      decision: input.decision,
      note: reviewNote,
    });
  }

  return serializeProfileChangeRequest(updated);
}

export async function listModerationJobs(query: ModerationJobsQueryInput) {
  const andFilters: Prisma.JobPostingWhereInput[] = [];
  if (query.moderationStatus) {
    andFilters.push({ moderationStatus: query.moderationStatus });
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { roleTitle: { contains: q, mode: "insensitive" } },
        { company: { contains: q, mode: "insensitive" } },
        { location: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.JobPostingWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};
  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.jobPosting.count({ where }),
    prisma.jobPosting.findMany({
      where,
      include: {
        referrer: { select: authorSummarySelect },
      },
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeJobPosting),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function moderateJobPosting(
  jobId: string,
  actor: User,
  input: ModerateJobInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.jobPosting.findUnique({
    where: { id: jobId },
  });
  if (!existing) {
    throw new AppError(404, "JOB_NOT_FOUND", "Lowongan kerja tidak ditemukan.");
  }

  const nextStatus = input.moderationStatus as ModerationStatus;
  const isApproved = nextStatus === ModerationStatus.APPROVED;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.jobPosting.update({
      where: { id: jobId },
      data: {
        moderationStatus: nextStatus,
        moderationNote: input.moderationNote ?? null,
        moderatedById: actor.id,
        moderatedAt: new Date(),
        isActive: isApproved,
      },
      include: {
        referrer: { select: authorSummarySelect },
      },
    });

    await tx.notification.create({
      data: {
        userId: existing.referrerId,
        title: `Moderasi Lowongan: ${nextStatus}`,
        detail: input.moderationNote
          ? `Lowongan '${existing.roleTitle}' di ${existing.company} berstatus ${nextStatus}: ${input.moderationNote}`
          : `Lowongan '${existing.roleTitle}' di ${existing.company} berstatus ${nextStatus}.`,
        linkUrl: `/lowongan/${jobId}`,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "JOB_MODERATED",
        targetType: "JOB",
        targetId: jobId,
        summary: `Lowongan '${existing.roleTitle}' (${existing.company}) dimoderasi menjadi ${nextStatus}.`,
        metadata: {
          moderationStatus: nextStatus,
          moderationNote: input.moderationNote ?? null,
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return serializeJobPosting(updated);
}

export async function listModerationThreads(query: ModerationJobsQueryInput) {
  const andFilters: Prisma.ThreadWhereInput[] = [];
  if (query.moderationStatus) {
    andFilters.push({ moderationStatus: query.moderationStatus });
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { body: { contains: q, mode: "insensitive" } },
        { author: { fullName: { contains: q, mode: "insensitive" } } },
      ],
    });
  }

  const where: Prisma.ThreadWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};
  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.thread.count({ where }),
    prisma.thread.findMany({
      where,
      include: {
        author: { select: authorSummarySelect },
        category: true,
        _count: {
          select: { replies: true, supports: true, bookmarks: true },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((t) => serializeThread(t)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function moderateThread(
  threadId: string,
  actor: User,
  input: ModerateJobInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.thread.findUnique({
    where: { id: threadId },
  });
  if (!existing) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

  const nextStatus = input.moderationStatus as ModerationStatus;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.thread.update({
      where: { id: threadId },
      data: {
        moderationStatus: nextStatus,
        moderationNote: input.moderationNote ?? null,
        moderatedById: actor.id,
        moderatedAt: new Date(),
      },
      include: {
        author: { select: authorSummarySelect },
        category: true,
        _count: {
          select: { replies: true, supports: true, bookmarks: true },
        },
      },
    });

    await tx.notification.create({
      data: {
        userId: existing.authorId,
        title: `Moderasi Diskusi: ${nextStatus}`,
        detail: input.moderationNote
          ? `Utas '${existing.title}' berstatus ${nextStatus}: ${input.moderationNote}`
          : `Utas '${existing.title}' berstatus ${nextStatus}.`,
        linkUrl: `/threads/${threadId}`,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "THREAD_MODERATED",
        targetType: "THREAD",
        targetId: threadId,
        summary: `Utas '${existing.title}' dimoderasi menjadi ${nextStatus}.`,
        metadata: {
          moderationStatus: nextStatus,
          moderationNote: input.moderationNote ?? null,
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return serializeThread(updated);
}

export async function listModerationEvents(query: ModerationJobsQueryInput) {
  const andFilters: Prisma.EventWhereInput[] = [];
  if (query.moderationStatus) {
    andFilters.push({ moderationStatus: query.moderationStatus });
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { location: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.EventWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};
  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.event.count({ where }),
    prisma.event.findMany({
      where,
      include: {
        creator: { select: authorSummarySelect },
        _count: { select: { rsvps: true } },
      },
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((ev) => serializeEvent(ev)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function moderateEvent(
  eventId: string,
  actor: User,
  input: ModerateJobInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.event.findUnique({
    where: { id: eventId },
  });
  if (!existing) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  const nextStatus = input.moderationStatus as ModerationStatus;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.event.update({
      where: { id: eventId },
      data: {
        moderationStatus: nextStatus,
        moderationNote: input.moderationNote ?? null,
        moderatedById: actor.id,
        moderatedAt: new Date(),
      },
      include: {
        creator: { select: authorSummarySelect },
        _count: { select: { rsvps: true } },
      },
    });

    await tx.notification.create({
      data: {
        userId: existing.creatorId,
        title: `Moderasi Kegiatan: ${nextStatus}`,
        detail: input.moderationNote
          ? `Kegiatan '${existing.title}' berstatus ${nextStatus}: ${input.moderationNote}`
          : `Kegiatan '${existing.title}' berstatus ${nextStatus}.`,
        linkUrl: `/kegiatan/${eventId}`,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "EVENT_MODERATED",
        targetType: "EVENT",
        targetId: eventId,
        summary: `Kegiatan '${existing.title}' dimoderasi menjadi ${nextStatus}.`,
        metadata: {
          moderationStatus: nextStatus,
          moderationNote: input.moderationNote ?? null,
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return serializeEvent(updated);
}

export async function getEventParticipants(eventId: string, currentUserId?: string) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: {
      creator: { select: authorSummarySelect },
      _count: { select: { rsvps: true } },
      ...(currentUserId
        ? {
            rsvps: {
              where: { userId: currentUserId },
              select: { userId: true },
            },
          }
        : {}),
    },
  });

  if (!event) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  const rsvps = await prisma.eventRsvp.findMany({
    where: { eventId },
    include: {
      user: {
        select: {
          id: true,
          nim: true,
          fullName: true,
          email: true,
          cohortYear: true,
          graduationYear: true,
          studyProgram: true,
          academicStatus: true,
          verificationStatus: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    event: serializeEvent(event, currentUserId),
    participants: rsvps.map((r) => ({
      rsvpId: r.id,
      status: r.status,
      registeredAt: r.createdAt.toISOString(),
      user: r.user,
    })),
  };
}

export async function listAdminReports(query: AdminReportsQueryInput) {
  const where: Prisma.UserReportWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.targetType) where.targetType = query.targetType;

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.userReport.count({ where }),
    prisma.userReport.findMany({
      where,
      include: {
        reporter: {
          select: {
            ...authorSummarySelect,
            email: true,
          },
        },
        assignedTo: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
      orderBy: [{ createdAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: rows.map(serializeUserReport),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function reviewUserReport(
  reportId: string,
  actor: User,
  input: ReviewReportInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.userReport.findUnique({
    where: { id: reportId },
  });
  if (!existing) {
    throw new AppError(404, "REPORT_NOT_FOUND", "Laporan tidak ditemukan.");
  }

  const nextStatus = input.status as ReportStatus;
  const isClosed =
    nextStatus === ReportStatus.RESOLVED || nextStatus === ReportStatus.DISMISSED;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.userReport.update({
      where: { id: reportId },
      data: {
        status: nextStatus,
        assignedToId: actor.id,
        resolutionNote: input.resolutionNote ?? null,
        resolvedAt: isClosed ? new Date() : null,
      },
      include: {
        reporter: {
          select: {
            ...authorSummarySelect,
            email: true,
          },
        },
        assignedTo: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    });

    await tx.notification.create({
      data: {
        userId: existing.reporterId,
        title: `Pembaruan Laporan: ${nextStatus}`,
        detail: input.resolutionNote
          ? `Laporan "${existing.subject}" berstatus ${nextStatus}: ${input.resolutionNote}`
          : `Laporan "${existing.subject}" telah diperbarui menjadi ${nextStatus}.`,
        linkUrl: "/masukan",
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "USER_REPORT_REVIEWED",
        targetType: "REPORT",
        targetId: reportId,
        summary: `Laporan "${existing.subject}" diperbarui menjadi ${nextStatus}.`,
        metadata: {
          status: nextStatus,
          resolutionNote: input.resolutionNote ?? null,
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return serializeUserReport(updated);
}
