import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import {
  AccountStatus,
  Role,
  VerificationStatus,
  type Prisma,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { resolveUserPermissions } from "../../config/permissionStore";
import { notifyActiveAdmins } from "../../utils/adminNotify";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import { serializeRegistrationHistory } from "../../utils/serializers";
import { sanitizeDirectoryUser, sanitizeUser } from "../../utils/userSerializer";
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
    const oldAbsolutePath = path.resolve(process.cwd(), user.verificationDocPath);
    await fs.promises.unlink(oldAbsolutePath).catch(() => undefined);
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

    return saved;
  });

  if (user.verificationDocPath && user.verificationDocPath !== relativeDocPath) {
    const oldAbsolutePath = path.resolve(process.cwd(), user.verificationDocPath);
    await fs.promises.unlink(oldAbsolutePath).catch(() => undefined);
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
