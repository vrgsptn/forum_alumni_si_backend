import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import {
  AcademicStatus,
  AccountStatus,
  ChangeRequestStatus,
  ModerationStatus,
  PermissionEffect,
  Prisma,
  ReportStatus,
  Role,
  VerificationStatus,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import {
  ADMIN_ROLES,
  isAdminRole,
  isSuperAdminRole,
  type AppPermission,
} from "../../config/permissions";
import {
  resolveUserPermissions,
  resolveUsersPermissionsBatch,
} from "../../config/permissionStore";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import {
  serializeAuditLog,
  serializeProfileChangeRequest,
  serializeRegistrationHistory,
} from "../../utils/serializers";
import { sanitizeAdminUser } from "../../utils/userSerializer";
import type {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  AdminUsersQueryInput,
  AuditLogsQueryInput,
  CreateAdminAccountInput,
  CreateRegistryInput,
  ExportUsersQueryInput,
  PeriodQueryInput,
  RegistryQueryInput,
  UpdateAccountStatusInput,
  UpdateUserRoleInput,
} from "./admin.schema";

const BCRYPT_ROUNDS = 12;

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

const EXPORT_HEADERS = [
  "NIM",
  "Nama Lengkap",
  "Email",
  "Status Akademik",
  "Angkatan",
  "Tahun Lulus",
  "Universitas",
  "Fakultas",
  "Program Studi",
  "Konsentrasi",
  "Peran",
  "Status Verifikasi",
  "Email Terverifikasi",
  "Status Akun",
  "Jabatan",
  "Perusahaan",
  "Kota",
] as const;

function getPeriodRange(period: PeriodQueryInput["period"]): {
  startDate: Date;
  buckets: Array<{ key: string; label: string; start: Date; end: Date }>;
} {
  const now = new Date();
  const buckets: Array<{ key: string; label: string; start: Date; end: Date }> = [];

  if (period === "7d" || period === "30d") {
    const days = period === "7d" ? 7 : 30;
    const startDate = new Date(now);
    startDate.setHours(0, 0, 0, 0);
    startDate.setDate(startDate.getDate() - (days - 1));

    for (let i = 0; i < days; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const end = new Date(d);
      end.setHours(23, 59, 59, 999);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
      });
      buckets.push({ key, label, start: d, end });
    }
    return { startDate, buckets };
  }

  if (period === "90d") {
    // 13 weekly buckets (~90 days)
    const startDate = new Date(now);
    startDate.setHours(0, 0, 0, 0);
    startDate.setDate(startDate.getDate() - 89);

    for (let i = 0; i < 13; i++) {
      const start = new Date(startDate);
      start.setDate(startDate.getDate() + i * 7);
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      end.setHours(23, 59, 59, 999);
      if (end > now) {
        end.setTime(now.getTime());
      }
      const key = start.toISOString().slice(0, 10);
      const label = start.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
      });
      buckets.push({ key, label, start, end });
    }
    return { startDate, buckets };
  }

  // 12m: 12 monthly buckets
  const startDate = new Date(now.getFullYear(), now.getMonth() - 11, 1, 0, 0, 0, 0);
  for (let i = 0; i < 12; i++) {
    const start = new Date(startDate.getFullYear(), startDate.getMonth() + i, 1, 0, 0, 0, 0);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 0, 23, 59, 59, 999);
    const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}`;
    const label = start.toLocaleDateString("id-ID", {
      month: "short",
      year: "2-digit",
    });
    buckets.push({ key, label, start, end });
  }
  return { startDate, buckets };
}

export async function getAdminStats() {
  const [
    totalUsers,
    verifiedUsers,
    pendingReviewUsers,
    unverifiedUsers,
    rejectedUsers,
    totalStudents,
    totalAlumni,
    totalThreads,
    totalEvents,
    totalJobs,
    totalAnnouncements,
    totalRegistryEntries,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { isVerified: true } }),
    prisma.user.count({
      where: {
        verificationStatus: {
          in: [
            VerificationStatus.PENDING,
            VerificationStatus.UNDER_REVIEW,
            VerificationStatus.NEEDS_REVISION,
          ],
        },
      },
    }),
    prisma.user.count({
      where: { verificationStatus: VerificationStatus.PENDING },
    }),
    prisma.user.count({
      where: { verificationStatus: VerificationStatus.REJECTED },
    }),
    prisma.user.count({ where: { academicStatus: AcademicStatus.STUDENT } }),
    prisma.user.count({ where: { academicStatus: AcademicStatus.ALUMNI } }),
    prisma.thread.count(),
    prisma.event.count(),
    prisma.jobPosting.count(),
    prisma.announcement.count(),
    prisma.academicRegistry.count(),
  ]);

  return {
    totalUsers,
    verifiedUsers,
    pendingVerifications: pendingReviewUsers,
    pendingReviewUsers,
    unverifiedUsers,
    rejectedUsers,
    totalStudents,
    activeStudents: totalStudents,
    totalAlumni,
    totalThreads,
    totalEvents,
    totalJobs,
    totalAnnouncements,
    totalRegistryEntries,
  };
}

export async function getAdminOverview(period: PeriodQueryInput["period"]) {
  const { startDate, buckets } = getPeriodRange(period);

  const [
    totalAlumni,
    newRegistrations,
    pendingVerifications,
    underReviewCount,
    needsRevisionCount,
    verifiedAlumni,
    rejectedAlumni,
    activeAlumni,
    inactiveAccounts,
    suspendedAccounts,
    totalThreads,
    totalEvents,
    totalJobs,
    totalAnnouncements,
    pendingChangeRequests,
    openReports,
    pendingJobs,
    pendingThreads,
    pendingEvents,
    trendRows,
    actionQueueUsers,
    recentAudits,
  ] = await Promise.all([
    prisma.user.count({ where: { role: Role.ALUMNI } }),
    prisma.user.count({
      where: { role: Role.ALUMNI, createdAt: { gte: startDate } },
    }),
    prisma.user.count({
      where: {
        role: Role.ALUMNI,
        verificationStatus: VerificationStatus.PENDING,
      },
    }),
    prisma.user.count({
      where: {
        role: Role.ALUMNI,
        verificationStatus: VerificationStatus.UNDER_REVIEW,
      },
    }),
    prisma.user.count({
      where: {
        role: Role.ALUMNI,
        verificationStatus: VerificationStatus.NEEDS_REVISION,
      },
    }),
    prisma.user.count({
      where: {
        role: Role.ALUMNI,
        verificationStatus: VerificationStatus.APPROVED,
      },
    }),
    prisma.user.count({
      where: {
        role: Role.ALUMNI,
        verificationStatus: VerificationStatus.REJECTED,
      },
    }),
    prisma.user.count({
      where: { role: Role.ALUMNI, accountStatus: AccountStatus.ACTIVE },
    }),
    prisma.user.count({
      where: { role: Role.ALUMNI, accountStatus: AccountStatus.INACTIVE },
    }),
    prisma.user.count({
      where: { role: Role.ALUMNI, accountStatus: AccountStatus.SUSPENDED },
    }),
    prisma.thread.count(),
    prisma.event.count(),
    prisma.jobPosting.count(),
    prisma.announcement.count(),
    prisma.profileChangeRequest.count({
      where: {
        status: {
          in: [ChangeRequestStatus.PENDING, ChangeRequestStatus.UNDER_REVIEW],
        },
      },
    }),
    prisma.userReport.count({
      where: {
        status: { in: [ReportStatus.OPEN, ReportStatus.INVESTIGATING] },
      },
    }),
    prisma.jobPosting.count({
      where: { moderationStatus: ModerationStatus.PENDING },
    }),
    prisma.thread.count({
      where: { moderationStatus: ModerationStatus.PENDING },
    }),
    prisma.event.count({
      where: { moderationStatus: ModerationStatus.PENDING },
    }),
    prisma.user.findMany({
      where: { role: Role.ALUMNI, createdAt: { gte: startDate } },
      select: { createdAt: true },
    }),
    prisma.user.findMany({
      where: {
        verificationStatus: {
          in: [
            VerificationStatus.PENDING,
            VerificationStatus.UNDER_REVIEW,
            VerificationStatus.NEEDS_REVISION,
          ],
        },
      },
      orderBy: [{ createdAt: "desc" }],
      take: 10,
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  const registrationTrend = buckets.map((bucket) => {
    const count = trendRows.filter(
      (r) => r.createdAt >= bucket.start && r.createdAt <= bucket.end
    ).length;
    return {
      date: bucket.key,
      label: bucket.label,
      count,
    };
  });

  const actionQueue = actionQueueUsers.map((u) => sanitizeAdminUser(u));

  return {
    metrics: {
      totalAlumni,
      newRegistrations,
      pendingVerifications,
      underReviewCount,
      needsRevisionCount,
      verifiedAlumni,
      rejectedAlumni,
      activeAlumni,
      inactiveAccounts,
      suspendedAccounts,
      totalThreads,
      totalEvents,
      totalJobs,
      totalAnnouncements,
    },
    pendingCounts: {
      registrations: pendingVerifications + underReviewCount + needsRevisionCount,
      changeRequests: pendingChangeRequests,
      openReports,
      pendingJobs,
      pendingThreads,
      pendingEvents,
    },
    registrationTrend,
    actionQueue,
    pendingQueue: actionQueue,
    recentAudits: recentAudits.map(serializeAuditLog),
  };
}

export async function getAdminAnalytics(period: PeriodQueryInput["period"]) {
  const { startDate, buckets } = getPeriodRange(period);

  const [
    periodUsers,
    pendingTotal,
    statusGroups,
    programGroups,
    gradYearGroups,
  ] = await Promise.all([
    prisma.user.findMany({
      where: { role: Role.ALUMNI, createdAt: { gte: startDate } },
      select: { createdAt: true, verificationStatus: true },
    }),
    prisma.user.count({
      where: {
        role: Role.ALUMNI,
        verificationStatus: {
          in: [
            VerificationStatus.PENDING,
            VerificationStatus.UNDER_REVIEW,
            VerificationStatus.NEEDS_REVISION,
          ],
        },
      },
    }),
    prisma.user.groupBy({
      by: ["verificationStatus"],
      where: { role: Role.ALUMNI },
      _count: { _all: true },
    }),
    prisma.user.groupBy({
      by: ["studyProgram"],
      where: { role: Role.ALUMNI },
      _count: { _all: true },
    }),
    prisma.user.groupBy({
      by: ["graduationYear"],
      where: { role: Role.ALUMNI, graduationYear: { not: null } },
      _count: { _all: true },
      orderBy: { graduationYear: "desc" },
    }),
  ]);

  const totalRegistrationsInPeriod = periodUsers.length;
  const approvedInPeriod = periodUsers.filter(
    (u) => u.verificationStatus === VerificationStatus.APPROVED
  ).length;
  const rejectedInPeriod = periodUsers.filter(
    (u) => u.verificationStatus === VerificationStatus.REJECTED
  ).length;

  const periodSeries = buckets.map((bucket) => {
    const inBucket = periodUsers.filter(
      (u) => u.createdAt >= bucket.start && u.createdAt <= bucket.end
    );
    return {
      date: bucket.key,
      label: bucket.label,
      total: inBucket.length,
      approved: inBucket.filter(
        (u) => u.verificationStatus === VerificationStatus.APPROVED
      ).length,
      rejected: inBucket.filter(
        (u) => u.verificationStatus === VerificationStatus.REJECTED
      ).length,
    };
  });

  return {
    period,
    totalRegistrationsInPeriod,
    approvedInPeriod,
    rejectedInPeriod,
    pendingTotal,
    byStatus: statusGroups.map((g) => ({
      status: g.verificationStatus,
      count: g._count._all,
    })),
    byStudyProgram: programGroups
      .map((g) => ({
        studyProgram: g.studyProgram,
        count: g._count._all,
      }))
      .sort((a, b) => b.count - a.count),
    byGraduationYear: gradYearGroups.map((g) => ({
      graduationYear: g.graduationYear as number,
      count: g._count._all,
    })),
    periodSeries,
  };
}

export async function listAuditLogs(query: AuditLogsQueryInput) {
  const andFilters: Prisma.AuditLogWhereInput[] = [];
  if (query.action && query.action.trim().length > 0) {
    andFilters.push({
      action: { equals: query.action.trim(), mode: "insensitive" },
    });
  }
  if (query.targetType && query.targetType.trim().length > 0) {
    andFilters.push({
      targetType: { equals: query.targetType.trim(), mode: "insensitive" },
    });
  }
  if (query.actorId && query.actorId.trim().length > 0) {
    andFilters.push({ actorId: query.actorId.trim() });
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { summary: { contains: q, mode: "insensitive" } },
        { actorEmail: { contains: q, mode: "insensitive" } },
        { action: { contains: q, mode: "insensitive" } },
        { targetType: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.AuditLogWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};
  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeAuditLog),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function listAdminUsers(query: AdminUsersQueryInput) {
  const andFilters: Prisma.UserWhereInput[] = [];

  if (query.role) {
    andFilters.push({ role: query.role });
  }
  if (query.verificationStatus) {
    andFilters.push({ verificationStatus: query.verificationStatus });
  }
  if (query.accountStatus) {
    andFilters.push({ accountStatus: query.accountStatus });
  }
  if (query.academicStatus) {
    andFilters.push({ academicStatus: query.academicStatus });
  }
  if (query.studyProgram && query.studyProgram.trim().length > 0) {
    andFilters.push({
      studyProgram: { contains: query.studyProgram.trim(), mode: "insensitive" },
    });
  }
  if (query.graduationYear !== undefined) {
    andFilters.push({ graduationYear: query.graduationYear });
  }
  if (query.isActive !== undefined) {
    andFilters.push({ isActive: query.isActive });
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { fullName: { contains: q, mode: "insensitive" } },
        { nim: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { company: { contains: q, mode: "insensitive" } },
        { roleTitle: { contains: q, mode: "insensitive" } },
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

  const permsMap = await resolveUsersPermissionsBatch(users);
  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: users.map((u) => {
      const resolved = permsMap.get(u.id);
      return sanitizeAdminUser(u, {
        permissions: resolved?.effectivePermissions,
        overrideCount: resolved?.overrides.length ?? 0,
      });
    }),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

async function assertNotLastActiveSuperAdmin(
  tx: Prisma.TransactionClient | typeof prisma,
  targetUser: Pick<User, "id" | "role" | "accountStatus" | "isActive">
) {
  if (
    !isSuperAdminRole(targetUser.role) ||
    targetUser.accountStatus !== AccountStatus.ACTIVE ||
    !targetUser.isActive
  ) {
    return;
  }

  const remainingActiveSuperAdmins = await tx.user.count({
    where: {
      id: { not: targetUser.id },
      role: { in: [Role.SUPER_ADMIN, Role.ADMIN] },
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
  });

  if (remainingActiveSuperAdmins === 0) {
    throw new AppError(
      400,
      "LAST_SUPER_ADMIN",
      "Tidak dapat menurunkan, menangguhkan, atau menghapus Super Admin aktif terakhir."
    );
  }
}

export async function getAdminUserDetail(userId: string) {
  const [
    user,
    histories,
    changeRequests,
    recentAuditLogs,
    threadsCount,
    repliesCount,
    jobsCount,
    rsvpsCount,
    overrideRows,
  ] = await Promise.all([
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
    prisma.profileChangeRequest.findMany({
      where: { userId },
      include: {
        reviewedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.auditLog.findMany({
      where: {
        OR: [{ actorId: userId }, { targetType: "USER", targetId: userId }],
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.thread.count({ where: { authorId: userId } }),
    prisma.threadReply.count({ where: { authorId: userId } }),
    prisma.jobPosting.count({ where: { referrerId: userId } }),
    prisma.eventRsvp.count({ where: { userId } }),
    prisma.userPermissionOverride.findMany({
      where: { userId },
      include: {
        grantedBy: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const resolved = await resolveUserPermissions(user, overrideRows);
  const serializedOverrides = overrideRows.map((ov) => ({
    permission: ov.permission,
    effect: ov.effect,
    reason: ov.reason,
    updatedAt: ov.updatedAt.toISOString(),
    grantedBy: ov.grantedBy
      ? {
          id: ov.grantedBy.id,
          fullName: ov.grantedBy.fullName,
          email: ov.grantedBy.email,
        }
      : null,
  }));

  return {
    user: sanitizeAdminUser(user, {
      permissions: resolved.effectivePermissions,
      rolePermissions: resolved.rolePermissions,
      permissionOverrides: serializedOverrides,
      overrideCount: serializedOverrides.length,
    }),
    registrationHistory: histories.map((h) =>
      serializeRegistrationHistory(h, { includeInternalNote: true })
    ),
    changeRequests: changeRequests.map(serializeProfileChangeRequest),
    recentAuditLogs: recentAuditLogs.map(serializeAuditLog),
    counts: {
      threads: threadsCount,
      replies: repliesCount,
      jobs: jobsCount,
      rsvps: rsvpsCount,
    },
  };
}

export async function createAdminUser(
  input: AdminCreateUserInput,
  actor: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  if (input.role !== Role.ALUMNI && !actorPermissions.has("users.role")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menetapkan peran administrator."
    );
  }

  if (isSuperAdminRole(input.role) && !isSuperAdminRole(actor.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Hanya Super Admin yang dapat membuat akun dengan peran Super Admin."
    );
  }

  const resolvedVerified =
    input.isVerified === true ||
    input.verificationStatus === VerificationStatus.APPROVED;

  if (resolvedVerified && !actorPermissions.has("registrations.review")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk langsung menyetujui status verifikasi akun."
    );
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ email: input.email }, { nim: input.nim }],
    },
    select: { email: true, nim: true },
  });

  if (existing) {
    if (existing.email === input.email) {
      throw new AppError(409, "EMAIL_EXISTS", "Email sudah terdaftar.");
    }
    throw new AppError(409, "NIM_EXISTS", "NIM sudah terdaftar.");
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const resolvedStatus = resolvedVerified
    ? VerificationStatus.APPROVED
    : (input.verificationStatus ?? VerificationStatus.PENDING);

  const resolvedAccountStatus =
    input.accountStatus ??
    (input.isActive ? AccountStatus.ACTIVE : AccountStatus.INACTIVE);
  const resolvedActive = resolvedAccountStatus === AccountStatus.ACTIVE;

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        nim: input.nim,
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        cohortYear: input.cohortYear,
        graduationYear: input.graduationYear ?? null,
        university: input.university,
        faculty: input.faculty,
        studyProgram: input.studyProgram,
        concentration: input.concentration ?? null,
        academicStatus: input.academicStatus,
        role: input.role,
        roleTitle: input.roleTitle ?? null,
        company: input.company ?? null,
        city: input.city ?? null,
        phone: input.phone ?? null,
        linkedinUrl: input.linkedinUrl ?? null,
        bio: input.bio ?? null,
        accountStatus: resolvedAccountStatus,
        isActive: resolvedActive,
        isVerified: resolvedVerified,
        verificationStatus: resolvedStatus,
        internalAdminNote: input.internalAdminNote ?? null,
        emailVerifiedAt: resolvedVerified ? new Date() : null,
      },
    });

    await tx.registrationStatusHistory.create({
      data: {
        userId: user.id,
        fromStatus: null,
        toStatus: resolvedStatus,
        changedById: actor.id,
        reason: "Akun dibuat oleh administrator.",
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "USER_CREATED",
        targetType: "USER",
        targetId: user.id,
        summary: `Admin membuat akun ${user.fullName} (${user.email}, role=${user.role}).`,
        metadata: { role: user.role, verificationStatus: resolvedStatus },
        ipAddress,
      },
      tx
    );

    return user;
  });

  return sanitizeAdminUser(created);
}

export async function updateAdminUser(
  userId: string,
  input: AdminUpdateUserInput,
  actor: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
  });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (
    isAdminRole(existing.role) &&
    userId !== actor.id &&
    !actorPermissions.has("admins.manage")
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah akun administrator."
    );
  }

  if (input.role !== undefined && input.role !== existing.role) {
    if (userId === actor.id) {
      throw new AppError(
        400,
        "CANNOT_CHANGE_OWN_ROLE",
        "Anda tidak dapat mengubah peran akun Anda sendiri."
      );
    }
    if (!actorPermissions.has("users.role")) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Anda tidak memiliki izin untuk mengubah peran pengguna."
      );
    }
    if (
      (isSuperAdminRole(existing.role) || isSuperAdminRole(input.role)) &&
      !isSuperAdminRole(actor.role)
    ) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Hanya Super Admin yang dapat mengubah atau menetapkan peran Super Admin."
      );
    }
    if (isSuperAdminRole(existing.role) && !isSuperAdminRole(input.role)) {
      await assertNotLastActiveSuperAdmin(prisma, existing);
    }
  }

  const nextRequestedAccountStatus =
    input.accountStatus !== undefined
      ? input.accountStatus
      : input.isActive !== undefined
        ? input.isActive
          ? AccountStatus.ACTIVE
          : AccountStatus.INACTIVE
        : undefined;

  if (
    nextRequestedAccountStatus !== undefined &&
    nextRequestedAccountStatus !== AccountStatus.ACTIVE
  ) {
    if (userId === actor.id) {
      throw new AppError(
        400,
        "CANNOT_MODIFY_OWN_ACCOUNT_STATUS",
        "Anda tidak dapat menonaktifkan atau menangguhkan akun Anda sendiri."
      );
    }
    await assertNotLastActiveSuperAdmin(prisma, existing);
  }

  if (
    (input.verificationStatus !== undefined &&
      input.verificationStatus !== existing.verificationStatus) ||
    (input.isVerified !== undefined && input.isVerified !== existing.isVerified)
  ) {
    if (!actorPermissions.has("registrations.review")) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Anda tidak memiliki izin untuk mengubah status verifikasi pengguna."
      );
    }
  }

  const data: Prisma.UserUpdateInput = {};

  if (input.fullName !== undefined) data.fullName = input.fullName;
  if (input.nim !== undefined) data.nim = input.nim;
  if (input.email !== undefined) data.email = input.email;
  if (input.cohortYear !== undefined) data.cohortYear = input.cohortYear;
  if (input.graduationYear !== undefined) data.graduationYear = input.graduationYear;
  if (input.university !== undefined) data.university = input.university;
  if (input.faculty !== undefined) data.faculty = input.faculty;
  if (input.studyProgram !== undefined) data.studyProgram = input.studyProgram;
  if (input.concentration !== undefined) data.concentration = input.concentration;
  if (input.academicStatus !== undefined) data.academicStatus = input.academicStatus;
  if (input.role !== undefined) data.role = input.role;
  if (input.internalAdminNote !== undefined)
    data.internalAdminNote = input.internalAdminNote;

  if (input.accountStatus !== undefined) {
    data.accountStatus = input.accountStatus;
    data.isActive = input.accountStatus === AccountStatus.ACTIVE;
    if (input.accountStatus === AccountStatus.SUSPENDED) {
      data.suspendedAt = existing.suspendedAt ?? new Date();
    } else {
      data.suspendReason = null;
      data.suspendedAt = null;
    }
  } else if (input.isActive !== undefined) {
    data.isActive = input.isActive;
    data.accountStatus = input.isActive
      ? AccountStatus.ACTIVE
      : AccountStatus.INACTIVE;
  }

  if (input.verificationNote !== undefined)
    data.verificationNote = input.verificationNote;
  if (input.roleTitle !== undefined) data.roleTitle = input.roleTitle;
  if (input.company !== undefined) data.company = input.company;
  if (input.city !== undefined) data.city = input.city;
  if (input.phone !== undefined) data.phone = input.phone;
  if (input.linkedinUrl !== undefined) data.linkedinUrl = input.linkedinUrl;
  if (input.bio !== undefined) data.bio = input.bio;

  if (input.unlockAccount) {
    data.failedLoginAttempts = 0;
    data.lockedUntil = null;
  }

  if (input.verificationStatus !== undefined || input.isVerified !== undefined) {
    let nextVerified = existing.isVerified;
    let nextStatus = existing.verificationStatus;

    if (input.verificationStatus !== undefined && input.isVerified !== undefined) {
      nextStatus = input.verificationStatus;
      nextVerified = input.isVerified;
    } else if (input.verificationStatus !== undefined) {
      nextStatus = input.verificationStatus;
      nextVerified = input.verificationStatus === VerificationStatus.APPROVED;
    } else if (input.isVerified !== undefined) {
      nextVerified = input.isVerified;
      if (input.isVerified) {
        nextStatus = VerificationStatus.APPROVED;
      } else if (existing.verificationStatus === VerificationStatus.APPROVED) {
        nextStatus = VerificationStatus.PENDING;
      }
    }

    data.isVerified = nextVerified;
    data.verificationStatus = nextStatus;
    if (nextVerified && !existing.emailVerifiedAt) {
      data.emailVerifiedAt = new Date();
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id: userId },
      data,
    });

    if (
      saved.accountStatus !== AccountStatus.ACTIVE ||
      !saved.isActive
    ) {
      await tx.session.deleteMany({ where: { userId } });
    }

    await recordAuditLog(
      {
        actor,
        action: "USER_UPDATED",
        targetType: "USER",
        targetId: userId,
        summary: `Admin memperbarui data pengguna ${saved.fullName} (${saved.nim}).`,
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return sanitizeAdminUser(updated);
}

export async function updateUserAccountStatus(
  userId: string,
  actor: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateAccountStatusInput,
  ipAddress: string | null = null
) {
  if (userId === actor.id && input.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(
      400,
      "CANNOT_MODIFY_OWN_ACCOUNT_STATUS",
      "Anda tidak dapat menonaktifkan atau menangguhkan akun Anda sendiri."
    );
  }

  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (isAdminRole(existing.role) && !actorPermissions.has("admins.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah status akun administrator."
    );
  }

  if (input.accountStatus !== AccountStatus.ACTIVE) {
    await assertNotLastActiveSuperAdmin(prisma, existing);
  }

  const isActive = input.accountStatus === AccountStatus.ACTIVE;
  const suspendReason =
    input.accountStatus === AccountStatus.SUSPENDED
      ? (input.reason ?? null)
      : null;
  const suspendedAt =
    input.accountStatus === AccountStatus.SUSPENDED ? new Date() : null;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id: userId },
      data: {
        accountStatus: input.accountStatus,
        isActive,
        suspendReason,
        suspendedAt,
      },
    });

    if (!isActive) {
      await tx.session.deleteMany({ where: { userId } });
    }

    await tx.notification.create({
      data: {
        userId,
        title: `Status Akun: ${input.accountStatus}`,
        detail:
          input.accountStatus === AccountStatus.ACTIVE
            ? "Akun Anda kembali aktif dan dapat digunakan."
            : input.reason
              ? `Status akun Anda diubah menjadi ${input.accountStatus}: ${input.reason}`
              : `Status akun Anda diubah menjadi ${input.accountStatus}.`,
        linkUrl: "/profil",
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "USER_ACCOUNT_STATUS_CHANGED",
        targetType: "USER",
        targetId: userId,
        summary: `Status akun ${saved.fullName} (${saved.nim}) diubah dari ${existing.accountStatus} ke ${input.accountStatus}.`,
        metadata: {
          fromAccountStatus: existing.accountStatus,
          toAccountStatus: input.accountStatus,
          reason: input.reason ?? null,
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return sanitizeAdminUser(updated);
}

export async function updateUserRole(
  userId: string,
  actor: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateUserRoleInput,
  ipAddress: string | null = null
) {
  if (userId === actor.id) {
    throw new AppError(
      400,
      "CANNOT_CHANGE_OWN_ROLE",
      "Anda tidak dapat mengubah peran akun Anda sendiri."
    );
  }

  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (
    isAdminRole(existing.role) &&
    !actorPermissions.has("admins.manage") &&
    !isSuperAdminRole(actor.role)
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah peran akun administrator."
    );
  }

  if (
    (isSuperAdminRole(existing.role) || isSuperAdminRole(input.role)) &&
    !isSuperAdminRole(actor.role)
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Hanya Super Admin yang dapat mengubah atau menetapkan peran Super Admin."
    );
  }

  if (isSuperAdminRole(existing.role) && !isSuperAdminRole(input.role)) {
    await assertNotLastActiveSuperAdmin(prisma, existing);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.user.update({
      where: { id: userId },
      data: { role: input.role },
    });

    if (input.clearOverrides) {
      await tx.userPermissionOverride.deleteMany({
        where: { userId },
      });
    }

    await tx.notification.create({
      data: {
        userId,
        title: "Pembaruan Peran Akun",
        detail: `Peran akun Anda diperbarui menjadi ${input.role}.`,
        linkUrl: "/profil",
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "USER_ROLE_CHANGED",
        targetType: "USER",
        targetId: userId,
        summary: `Peran ${saved.fullName} (${saved.email}) diubah dari ${existing.role} menjadi ${input.role}.`,
        metadata: {
          fromRole: existing.role,
          toRole: input.role,
          clearOverrides: Boolean(input.clearOverrides),
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });

  const resolved = await resolveUserPermissions(updated);
  return sanitizeAdminUser(updated, {
    permissions: resolved.effectivePermissions,
    rolePermissions: resolved.rolePermissions,
    permissionOverrides: resolved.overrides,
    overrideCount: resolved.overrides.length,
  });
}

export async function deleteAdminUser(
  userId: string,
  actor: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  if (userId === actor.id) {
    throw new AppError(
      400,
      "CANNOT_DELETE_SELF",
      "Anda tidak dapat menghapus akun Anda sendiri."
    );
  }

  const existing = await prisma.user.findUnique({
    where: { id: userId },
  });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (isAdminRole(existing.role) && !actorPermissions.has("admins.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus akun administrator."
    );
  }

  await assertNotLastActiveSuperAdmin(prisma, existing);

  await prisma.$transaction(async (tx) => {
    await tx.user.delete({
      where: { id: userId },
    });

    await recordAuditLog(
      {
        actor,
        action: "USER_DELETED",
        targetType: "USER",
        targetId: userId,
        summary: `Admin menghapus akun ${existing.fullName} (${existing.email}, NIM ${existing.nim}).`,
        ipAddress,
      },
      tx
    );
  });

  const mediaPaths = [
    existing.verificationDocPath,
    existing.avatarPath,
    existing.bannerPath,
  ].filter((p): p is string => Boolean(p));

  if (mediaPaths.length > 0) {
    const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
    await Promise.all(
      mediaPaths.map(async (storedPath) => {
        const targetPath = path.resolve(process.cwd(), storedPath);
        const rel = path.relative(uploadRoot, targetPath);
        if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
          await fs.promises.unlink(targetPath).catch(() => undefined);
        }
      })
    );
  }
}

export async function listAdminAccounts() {
  const admins = await prisma.user.findMany({
    where: {
      OR: [
        { role: { in: [...ADMIN_ROLES] } },
        {
          permissionOverrides: {
            some: {
              permission: "admin.access",
              effect: PermissionEffect.GRANT,
            },
          },
        },
      ],
    },
    orderBy: [{ createdAt: "asc" }],
  });

  const permsMap = await resolveUsersPermissionsBatch(admins);

  return admins.map((admin) => {
    const resolved = permsMap.get(admin.id);
    return sanitizeAdminUser(admin, {
      permissions: resolved?.effectivePermissions,
      rolePermissions: resolved?.rolePermissions,
      permissionOverrides: resolved?.overrides,
      overrideCount: resolved?.overrides.length ?? 0,
    });
  });
}

export async function createAdminAccount(
  input: CreateAdminAccountInput,
  actor: User,
  ipAddress: string | null = null
) {
  if (isSuperAdminRole(input.role) && !isSuperAdminRole(actor.role)) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Hanya Super Admin yang dapat membuat akun dengan peran Super Admin."
    );
  }
  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ email: input.email }, { nim: input.nim }],
    },
    select: { email: true, nim: true },
  });

  if (existing) {
    if (existing.email === input.email) {
      throw new AppError(409, "EMAIL_EXISTS", "Email sudah terdaftar.");
    }
    throw new AppError(409, "NIM_EXISTS", "NIM sudah terdaftar.");
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const now = new Date();

  const created = await prisma.$transaction(async (tx) => {
    const adminUser = await tx.user.create({
      data: {
        nim: input.nim,
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        cohortYear: now.getFullYear(),
        university: "Universitas Widyatama",
        faculty: "Fakultas Teknik",
        studyProgram: "Sistem Informasi",
        academicStatus: AcademicStatus.ALUMNI,
        role: input.role,
        roleTitle: input.roleTitle ?? input.role,
        company: "Universitas Widyatama",
        emailVerifiedAt: now,
        isVerified: true,
        verificationStatus: VerificationStatus.APPROVED,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "ADMIN_ACCOUNT_CREATED",
        targetType: "USER",
        targetId: adminUser.id,
        summary: `Admin baru ${adminUser.fullName} (${adminUser.email}) dibuat dengan peran ${adminUser.role}.`,
        metadata: { role: adminUser.role },
        ipAddress,
      },
      tx
    );

    return adminUser;
  });

  return sanitizeAdminUser(created);
}

export async function resolveVerificationDocument(
  userId: string,
  actor: User,
  actorPermissions: ReadonlySet<AppPermission>
) {
  if (!actorPermissions.has("registrations.read") && actor.id !== userId) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengakses dokumen verifikasi ini."
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, verificationDocPath: true },
  });
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }
  if (!user.verificationDocPath) {
    throw new AppError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Dokumen verifikasi belum diunggah."
    );
  }

  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
  const targetPath = path.resolve(process.cwd(), user.verificationDocPath);
  const rel = path.relative(uploadRoot, targetPath);

  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new AppError(403, "FORBIDDEN", "Akses berkas tidak valid.");
  }

  try {
    await fs.promises.access(targetPath, fs.constants.R_OK);
  } catch {
    throw new AppError(
      404,
      "DOCUMENT_NOT_FOUND",
      "Berkas dokumen verifikasi tidak ditemukan."
    );
  }

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream";

  return {
    filePath: targetPath,
    filename: path.basename(targetPath),
    contentType,
  };
}

export async function listRegistry(query: RegistryQueryInput) {
  const where: Prisma.AcademicRegistryWhereInput = {};
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    where.OR = [
      { nim: { contains: q, mode: "insensitive" } },
      { fullName: { contains: q, mode: "insensitive" } },
      { university: { contains: q, mode: "insensitive" } },
      { studyProgram: { contains: q, mode: "insensitive" } },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.academicRegistry.count({ where }),
    prisma.academicRegistry.findMany({
      where,
      orderBy: [{ cohortYear: "desc" }, { fullName: "asc" }],
      skip,
      take: query.limit,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: items.map((entry) => ({
      ...entry,
      createdAt: entry.createdAt.toISOString(),
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function createRegistryEntry(
  input: CreateRegistryInput,
  actor: User,
  ipAddress: string | null = null
) {
  const existing = await prisma.academicRegistry.findUnique({
    where: { nim: input.nim },
  });
  if (existing) {
    throw new AppError(
      409,
      "NIM_EXISTS",
      "NIM sudah terdaftar pada Data Induk Akademik."
    );
  }

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.academicRegistry.create({
      data: {
        nim: input.nim,
        fullName: input.fullName,
        university: input.university,
        studyProgram: input.studyProgram,
        cohortYear: input.cohortYear,
        graduationYear: input.graduationYear ?? null,
        academicStatus: input.academicStatus,
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "REGISTRY_CREATED",
        targetType: "ACADEMIC_REGISTRY",
        targetId: row.id,
        summary: `Admin menambahkan NIM ${row.nim} (${row.fullName}) ke Data Induk Akademik.`,
        ipAddress,
      },
      tx
    );

    return row;
  });

  return {
    ...created,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function deleteRegistryEntry(
  id: string,
  actor: User,
  ipAddress: string | null = null
) {
  const existing = await prisma.academicRegistry.findUnique({
    where: { id },
  });
  if (!existing) {
    throw new AppError(
      404,
      "REGISTRY_NOT_FOUND",
      "Data induk akademik tidak ditemukan."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.academicRegistry.delete({
      where: { id },
    });

    await recordAuditLog(
      {
        actor,
        action: "REGISTRY_DELETED",
        targetType: "ACADEMIC_REGISTRY",
        targetId: id,
        summary: `Admin menghapus NIM ${existing.nim} (${existing.fullName}) dari Data Induk Akademik.`,
        ipAddress,
      },
      tx
    );
  });
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function mapUserToExportRow(user: User): Array<string | number> {
  return [
    user.nim,
    user.fullName,
    user.email,
    user.academicStatus,
    user.cohortYear,
    user.graduationYear ?? "",
    user.university,
    user.faculty,
    user.studyProgram,
    user.concentration ?? "",
    user.role,
    user.verificationStatus,
    user.emailVerifiedAt ? "Ya" : "Belum",
    user.accountStatus,
    user.roleTitle ?? "",
    user.company ?? "",
    user.city ?? "",
  ];
}

export async function exportUsersData(
  query: ExportUsersQueryInput,
  actor: User,
  ipAddress: string | null = null
) {
  const andFilters: Prisma.UserWhereInput[] = [];

  if (query.verificationStatus) {
    andFilters.push({ verificationStatus: query.verificationStatus });
  }
  if (query.accountStatus) {
    andFilters.push({ accountStatus: query.accountStatus });
  }
  if (query.cohort !== undefined) {
    andFilters.push({ cohortYear: query.cohort });
  }
  if (query.graduationYear !== undefined) {
    andFilters.push({ graduationYear: query.graduationYear });
  }
  if (query.academicStatus) {
    andFilters.push({ academicStatus: query.academicStatus });
  }
  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { fullName: { contains: q, mode: "insensitive" } },
        { nim: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { company: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.UserWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ cohortYear: "desc" }, { fullName: "asc" }],
  });

  await recordAuditLog({
    actor,
    action: "EXPORT_USERS",
    targetType: "EXPORT",
    summary: `Admin mengekspor ${users.length} data pengguna ke format ${query.format.toUpperCase()}.`,
    metadata: {
      format: query.format,
      exportedCount: users.length,
    },
    ipAddress,
  });

  const rows = users.map(mapUserToExportRow);

  if (query.format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Forum Alumni SI Widyatama";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Data Alumni SI");
    sheet.addRow([...EXPORT_HEADERS]);

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true };
    headerRow.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF3F4F6" },
    };

    for (const row of rows) {
      sheet.addRow(row);
    }

    EXPORT_HEADERS.forEach((header, idx) => {
      let maxLen = header.length;
      for (const row of rows) {
        const len = String(row[idx] ?? "").length;
        if (len > maxLen) maxLen = len;
      }
      sheet.getColumn(idx + 1).width = Math.min(45, Math.max(12, maxLen + 3));
    });

    const buffer = await workbook.xlsx.writeBuffer();
    return {
      format: "xlsx" as const,
      contentType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      filename: "data-alumni-si.xlsx",
      body: Buffer.from(buffer),
    };
  }

  const csvLines = [
    EXPORT_HEADERS.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  const csvWithBom = `\uFEFF${csvLines.join("\r\n")}`;

  return {
    format: "csv" as const,
    contentType: "text/csv; charset=utf-8",
    filename: "data-alumni-si.csv",
    body: Buffer.from(csvWithBom, "utf8"),
  };
}
