import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import {
  AccountStatus,
  ModerationStatus,
  VerificationStatus,
  type Prisma,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { isSuperAdminRole, type AppPermission } from "../../config/permissions";
import { resolveUserPermissions } from "../../config/permissionStore";
import { isVerifiedStatus } from "../../middleware/auth";
import { notifyActiveAdmins } from "../../utils/adminNotify";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import {
  serializeCategory,
  serializeRegistrationHistory,
} from "../../utils/serializers";
import {
  sanitizeDirectoryUser,
  sanitizePublicUser,
  sanitizeUser,
} from "../../utils/userSerializer";
import type {
  ChangePasswordInput,
  DirectoryQueryInput,
  ResubmitVerificationInput,
  UpdatePrivacyInput,
  UpdateProfileInput,
} from "./users.schema";

const BCRYPT_ROUNDS = 12;

export async function updateMyProfile(userId: string, input: UpdateProfileInput) {
  const data: Prisma.UserUpdateInput = {};

  if (input.fullName !== undefined) data.fullName = input.fullName;
  if (input.graduationYear !== undefined) data.graduationYear = input.graduationYear;
  if (input.roleTitle !== undefined) data.roleTitle = input.roleTitle;
  if (input.headline !== undefined) data.headline = input.headline;
  if (input.company !== undefined) data.company = input.company;
  if (input.concentration !== undefined) data.concentration = input.concentration;
  if (input.bio !== undefined) data.bio = input.bio;
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.linkedinUrl !== undefined) data.linkedinUrl = input.linkedinUrl;
  if (input.city !== undefined) data.city = input.city;

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
  });

  const resolved = await resolveUserPermissions(updated);
  return sanitizeUser(updated, {
    permissions: resolved.effectivePermissions,
    rolePermissions: resolved.rolePermissions,
    permissionOverrides: resolved.overrides,
    overrideCount: resolved.overrides.length,
  });
}

export async function updateMyPrivacy(userId: string, input: UpdatePrivacyInput) {
  const data: Prisma.UserUpdateInput = {};
  if (input.isVisibleInDirectory !== undefined) {
    data.isVisibleInDirectory = input.isVisibleInDirectory;
  }
  if (input.showEmailInDirectory !== undefined) {
    data.showEmailInDirectory = input.showEmailInDirectory;
  }
  if (input.showPhoneInDirectory !== undefined) {
    data.showPhoneInDirectory = input.showPhoneInDirectory;
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
  });

  const resolved = await resolveUserPermissions(updated);
  return sanitizeUser(updated, {
    permissions: resolved.effectivePermissions,
    rolePermissions: resolved.rolePermissions,
    permissionOverrides: resolved.overrides,
    overrideCount: resolved.overrides.length,
  });
}

export async function getMyRegistrationHistory(userId: string) {
  const rows = await prisma.registrationStatusHistory.findMany({
    where: { userId },
    include: {
      changedBy: {
        select: { id: true, fullName: true, email: true, role: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map((row) =>
    serializeRegistrationHistory(row, { includeInternalNote: false })
  );
}

export async function resubmitMyVerification(
  user: User,
  input: ResubmitVerificationInput,
  relativeDocPath: string | null,
  ipAddress: string | null
) {
  if (user.verificationStatus === VerificationStatus.APPROVED) {
    throw new AppError(
      400,
      "ALREADY_APPROVED",
      "Status keanggotaan Anda sudah disetujui."
    );
  }

  if (input.nim !== undefined && input.nim !== user.nim) {
    const existingNim = await prisma.user.findUnique({
      where: { nim: input.nim },
      select: { id: true },
    });
    if (existingNim && existingNim.id !== user.id) {
      throw new AppError(409, "NIM_EXISTS", "NIM sudah terdaftar pada akun lain.");
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id: user.id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.nim !== undefined ? { nim: input.nim } : {}),
        ...(input.cohortYear !== undefined ? { cohortYear: input.cohortYear } : {}),
        ...(input.graduationYear !== undefined
          ? { graduationYear: input.graduationYear }
          : {}),
        ...(input.university !== undefined ? { university: input.university } : {}),
        ...(input.faculty !== undefined ? { faculty: input.faculty } : {}),
        ...(input.studyProgram !== undefined
          ? { studyProgram: input.studyProgram }
          : {}),
        ...(input.concentration !== undefined
          ? { concentration: input.concentration }
          : {}),
        ...(relativeDocPath ? { verificationDocPath: relativeDocPath } : {}),
        verificationStatus: VerificationStatus.PENDING,
        isVerified: false,
        verificationNote: null,
      },
    });

    await tx.registrationStatusHistory.create({
      data: {
        userId: user.id,
        fromStatus: user.verificationStatus,
        toStatus: VerificationStatus.PENDING,
        changedById: user.id,
        reason: "Pengguna memperbarui data/dokumen untuk verifikasi ulang.",
      },
    });

    await notifyActiveAdmins(
      {
        permission: "registrations.review",
        title: "Pengajuan ulang verifikasi keanggotaan",
        detail: `${saved.fullName} mengirim ulang data/dokumen verifikasi untuk ditinjau.`,
        linkUrl: "/admin/registrations",
      },
      tx
    );

    await recordAuditLog(
      {
        actor: saved,
        action: "VERIFICATION_RESUBMITTED",
        targetType: "USER",
        targetId: saved.id,
        summary: `${saved.fullName} (${saved.nim}) mengirim ulang verifikasi keanggotaan.`,
        ipAddress,
      },
      tx
    );

    return saved;
  });

  if (
    relativeDocPath &&
    user.verificationDocPath &&
    user.verificationDocPath !== relativeDocPath
  ) {
    const oldAbsolutePath = resolveSafeUploadPath(user.verificationDocPath);
    if (oldAbsolutePath) {
      await fs.promises.unlink(oldAbsolutePath).catch(() => undefined);
    }
  }

  const resolved = await resolveUserPermissions(updated);
  return sanitizeUser(updated, {
    permissions: resolved.effectivePermissions,
    rolePermissions: resolved.rolePermissions,
    permissionOverrides: resolved.overrides,
    overrideCount: resolved.overrides.length,
  });
}

export async function changeMyPassword(
  user: User,
  currentSessionId: string | undefined,
  input: ChangePasswordInput
) {
  const matches = await bcrypt.compare(input.currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError(
      400,
      "INVALID_CURRENT_PASSWORD",
      "Password saat ini tidak sesuai."
    );
  }

  const newHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    }),
    prisma.session.deleteMany({
      where: {
        userId: user.id,
        ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
      },
    }),
  ]);
}

export async function uploadVerificationDocument(
  user: User,
  relativeDocPath: string
) {
  if (user.verificationStatus === VerificationStatus.APPROVED && user.isVerified) {
    throw new AppError(
      400,
      "ALREADY_APPROVED",
      "Status keanggotaan Anda sudah disetujui."
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id: user.id },
      data: {
        verificationDocPath: relativeDocPath,
        verificationStatus: VerificationStatus.PENDING,
        isVerified: false,
        verificationNote: null,
      },
    });

    await tx.registrationStatusHistory.create({
      data: {
        userId: user.id,
        fromStatus: user.verificationStatus,
        toStatus: VerificationStatus.PENDING,
        changedById: user.id,
        reason: "Dokumen verifikasi baru diunggah oleh pengguna.",
      },
    });

    await notifyActiveAdmins(
      {
        permission: "registrations.review",
        title: "Dokumen verifikasi baru diunggah",
        detail: `${saved.fullName} mengunggah dokumen verifikasi untuk ditinjau.`,
        linkUrl: "/admin/registrations",
      },
      tx
    );

    return saved;
  });

  if (user.verificationDocPath && user.verificationDocPath !== relativeDocPath) {
    const oldAbsolutePath = resolveSafeUploadPath(user.verificationDocPath);
    if (oldAbsolutePath) {
      await fs.promises.unlink(oldAbsolutePath).catch(() => undefined);
    }
  }

  const resolved = await resolveUserPermissions(updated);
  return sanitizeUser(updated, {
    permissions: resolved.effectivePermissions,
    rolePermissions: resolved.rolePermissions,
    permissionOverrides: resolved.overrides,
    overrideCount: resolved.overrides.length,
  });
}

export async function getUsersDirectory(query: DirectoryQueryInput) {
  const baseWhere: Prisma.UserWhereInput = {
    isActive: true,
    accountStatus: AccountStatus.ACTIVE,
    isVisibleInDirectory: true,
    isVerified: true,
    verificationStatus: VerificationStatus.APPROVED,
    emailVerifiedAt: { not: null },
  };

  const where: Prisma.UserWhereInput = { ...baseWhere };
  const cohortFilter = query.cohort ?? query.cohortYear;

  if (cohortFilter !== undefined) {
    where.cohortYear = cohortFilter;
  }

  if (query.graduationYear !== undefined) {
    where.graduationYear = query.graduationYear;
  }

  if (query.studyProgram) {
    where.studyProgram = { equals: query.studyProgram, mode: "insensitive" };
  }

  if (query.concentration) {
    where.concentration = { equals: query.concentration, mode: "insensitive" };
  }

  if (query.academicStatus) {
    where.academicStatus = query.academicStatus;
  }

  if (query.search) {
    const q = query.search;
    where.OR = [
      { fullName: { contains: q, mode: "insensitive" } },
      { nim: { contains: q, mode: "insensitive" } },
      { roleTitle: { contains: q, mode: "insensitive" } },
      { headline: { contains: q, mode: "insensitive" } },
      { company: { contains: q, mode: "insensitive" } },
      { city: { contains: q, mode: "insensitive" } },
      { concentration: { contains: q, mode: "insensitive" } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [total, users, facetRows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      include: {
        socialLinks: {
          orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
          take: 3,
        },
        _count: {
          select: {
            socialLinks: true,
            certificates: true,
            experiences: true,
            skills: true,
          },
        },
      },
      orderBy: [{ isVerified: "desc" }, { cohortYear: "desc" }, { fullName: "asc" }],
      skip,
      take: query.limit,
    }),
    prisma.user.findMany({
      where: baseWhere,
      select: {
        cohortYear: true,
        graduationYear: true,
        studyProgram: true,
        concentration: true,
      },
    }),
  ]);

  const cohortsSet = new Set<number>();
  const graduationYearsSet = new Set<number>();
  const studyProgramsSet = new Set<string>();
  const concentrationsSet = new Set<string>();

  for (const row of facetRows) {
    cohortsSet.add(row.cohortYear);
    if (row.graduationYear !== null && row.graduationYear !== undefined) {
      graduationYearsSet.add(row.graduationYear);
    }
    if (row.studyProgram) studyProgramsSet.add(row.studyProgram);
    if (row.concentration) concentrationsSet.add(row.concentration);
  }

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: users.map(sanitizeDirectoryUser),
    facets: {
      cohorts: Array.from(cohortsSet).sort((a, b) => b - a),
      graduationYears: Array.from(graduationYearsSet).sort((a, b) => b - a),
      studyPrograms: Array.from(studyProgramsSet).sort((a, b) => a.localeCompare(b)),
      concentrations: Array.from(concentrationsSet).sort((a, b) => a.localeCompare(b)),
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function getPublicUserProfile(
  targetUserId: string,
  viewer: User,
  viewerPermissions?: ReadonlySet<AppPermission>
) {
  const isSelf = viewer.id === targetUserId;
  const canAdminReadUsers =
    isSuperAdminRole(viewer.role) ||
    Boolean(viewerPermissions?.has("users.read"));
  const hasAdminAccess =
    canAdminReadUsers || Boolean(viewerPermissions?.has("admin.access"));

  if (!isSelf && !hasAdminAccess && !isVerifiedStatus(viewer)) {
    throw new AppError(
      403,
      "VERIFICATION_REQUIRED",
      "Akun Anda harus terverifikasi untuk melihat profil anggota lain.",
      {
        verificationStatus: viewer.verificationStatus,
        isVerified: viewer.isVerified,
      }
    );
  }

  if (!isSelf && !hasAdminAccess && !viewerPermissions?.has("community.access")) {
    throw new AppError(
      403,
      "COMMUNITY_ACCESS_RESTRICTED",
      "Akses portal komunitas pada akun Anda sedang dibatasi oleh administrator."
    );
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: {
      socialLinks: {
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      },
      certificates: {
        orderBy: [{ displayOrder: "asc" }, { issueDate: "desc" }, { createdAt: "desc" }],
      },
      experiences: {
        orderBy: [
          { isCurrent: "desc" },
          { startDate: "desc" },
          { displayOrder: "asc" },
          { createdAt: "desc" },
        ],
      },
      skills: {
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "Profil pengguna tidak ditemukan.");
  }

  const isPubliclyVisible =
    target.isActive &&
    target.accountStatus === AccountStatus.ACTIVE &&
    target.isVerified &&
    target.verificationStatus === VerificationStatus.APPROVED &&
    target.isVisibleInDirectory;

  if (!isSelf && !canAdminReadUsers && !isPubliclyVisible) {
    throw new AppError(
      404,
      "USER_NOT_FOUND",
      "Profil pengguna tidak ditemukan atau tidak tersedia untuk dilihat publik."
    );
  }

  const threadWhere: Prisma.ThreadWhereInput = {
    authorId: target.id,
    moderationStatus: ModerationStatus.APPROVED,
  };
  const jobWhere: Prisma.JobPostingWhereInput = {
    referrerId: target.id,
    moderationStatus: ModerationStatus.APPROVED,
    isActive: true,
  };
  const eventWhere: Prisma.EventWhereInput = {
    creatorId: target.id,
    moderationStatus: ModerationStatus.APPROVED,
  };

  const [
    threadCount,
    jobCount,
    eventCount,
    recentThreads,
    recentJobs,
    recentEvents,
  ] = await Promise.all([
    prisma.thread.count({ where: threadWhere }),
    prisma.jobPosting.count({ where: jobWhere }),
    prisma.event.count({ where: eventWhere }),
    prisma.thread.findMany({
      where: threadWhere,
      include: {
        category: true,
        _count: {
          select: {
            replies: true,
            supports: true,
            bookmarks: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.jobPosting.findMany({
      where: jobWhere,
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.event.findMany({
      where: eventWhere,
      orderBy: { eventDate: "desc" },
      take: 5,
    }),
  ]);

  const includeEmail = isSelf || canAdminReadUsers || target.showEmailInDirectory;
  const includePhone = isSelf || canAdminReadUsers || target.showPhoneInDirectory;

  const baseProfile = sanitizePublicUser(target, {
    isSelf,
    includeEmail,
    includePhone,
    socialLinks: target.socialLinks,
    certificates: target.certificates,
    experiences: target.experiences,
    skills: target.skills,
  });

  return {
    ...baseProfile,
    stats: {
      threadCount,
      jobCount,
      eventCount,
    },
    recentThreads: recentThreads.map((t) => ({
      id: t.id,
      title: t.title,
      body: t.body,
      isPinned: t.isPinned,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      category: serializeCategory(t.category),
      _count: {
        replies: t._count.replies,
        supports: t._count.supports,
        bookmarks: t._count.bookmarks,
      },
    })),
    recentJobs: recentJobs.map((j) => ({
      id: j.id,
      roleTitle: j.roleTitle,
      company: j.company,
      workMode: j.workMode,
      location: j.location,
      description: j.description,
      applicationUrl: j.applicationUrl,
      isActive: j.isActive,
      createdAt: j.createdAt.toISOString(),
      updatedAt: j.updatedAt.toISOString(),
    })),
    recentEvents: recentEvents.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      format: e.format,
      location: e.location,
      eventDate: e.eventDate.toISOString(),
      createdAt: e.createdAt.toISOString(),
      updatedAt: e.updatedAt.toISOString(),
    })),
  };
}

function resolveSafeUploadPath(relativePath: string): string | null {
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
  const resolved = path.resolve(process.cwd(), relativePath);
  const rel = path.relative(uploadRoot, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }
  return resolved;
}

export async function updateMyMedia(
  user: User,
  kind: "avatar" | "banner",
  relativePath: string | null
) {
  const oldPath = kind === "avatar" ? user.avatarPath : user.bannerPath;
  const updated = await prisma.user.update({
    where: { id: user.id },
    data:
      kind === "avatar"
        ? { avatarPath: relativePath }
        : { bannerPath: relativePath },
  });

  if (oldPath && oldPath !== relativePath) {
    const absOld = resolveSafeUploadPath(oldPath);
    if (absOld) {
      await fs.promises.unlink(absOld).catch(() => undefined);
    }
  }

  const resolved = await resolveUserPermissions(updated);
  return sanitizeUser(updated, {
    permissions: resolved.effectivePermissions,
    rolePermissions: resolved.rolePermissions,
    permissionOverrides: resolved.overrides,
    overrideCount: resolved.overrides.length,
  });
}

export async function getUserMediaFilePath(
  userId: string,
  kind: "avatar" | "banner"
): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarPath: true, bannerPath: true },
  });
  const relativePath = kind === "avatar" ? user?.avatarPath : user?.bannerPath;
  if (!relativePath) {
    throw new AppError(
      404,
      "MEDIA_NOT_FOUND",
      kind === "avatar"
        ? "Foto profil belum tersedia."
        : "Foto banner belum tersedia."
    );
  }
  const absPath = resolveSafeUploadPath(relativePath);
  if (!absPath) {
    throw new AppError(
      404,
      "MEDIA_NOT_FOUND",
      kind === "avatar"
        ? "File foto profil tidak ditemukan."
        : "File foto banner tidak ditemukan."
    );
  }
  try {
    const stat = await fs.promises.stat(absPath);
    if (!stat.isFile()) {
      throw new Error("not-a-file");
    }
  } catch {
    throw new AppError(
      404,
      "MEDIA_NOT_FOUND",
      kind === "avatar"
        ? "File foto profil tidak ditemukan."
        : "File foto banner tidak ditemukan."
    );
  }
  return absPath;
}
