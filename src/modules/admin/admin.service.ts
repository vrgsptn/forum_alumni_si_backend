import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import {
  AcademicStatus,
  AccountStatus,
  Prisma,
  VerificationStatus,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { isAdminRole } from "../../config/permissions";
import { AppError } from "../../utils/response";
import { sanitizeUser } from "../../utils/userSerializer";
import type {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  AdminUsersQueryInput,
  CreateRegistryInput,
  ExportUsersQueryInput,
  RegistryQueryInput,
  ReviewVerificationInput,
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

export async function listAdminUsers(query: AdminUsersQueryInput) {
  const andFilters: Prisma.UserWhereInput[] = [];

  if (query.role) {
    andFilters.push({ role: query.role });
  }
  if (query.verificationStatus) {
    andFilters.push({ verificationStatus: query.verificationStatus });
  }
  if (query.academicStatus) {
    andFilters.push({ academicStatus: query.academicStatus });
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

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: users.map(sanitizeUser),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function createAdminUser(input: AdminCreateUserInput) {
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
  const resolvedVerified =
    input.isVerified === true ||
    input.verificationStatus === VerificationStatus.APPROVED;
  const resolvedStatus = resolvedVerified
    ? VerificationStatus.APPROVED
    : (input.verificationStatus ?? VerificationStatus.PENDING);

  const created = await prisma.user.create({
    data: {
      nim: input.nim,
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      cohortYear: input.cohortYear,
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
      accountStatus: input.isActive ? AccountStatus.ACTIVE : AccountStatus.INACTIVE,
      isActive: input.isActive,
      isVerified: resolvedVerified,
      verificationStatus: resolvedStatus,
      emailVerifiedAt: resolvedVerified ? new Date() : null,
    },
  });

  return sanitizeUser(created);
}

export async function updateAdminUser(
  userId: string,
  input: AdminUpdateUserInput
) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
  });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const data: Prisma.UserUpdateInput = {};

  if (input.fullName !== undefined) data.fullName = input.fullName;
  if (input.nim !== undefined) data.nim = input.nim;
  if (input.email !== undefined) data.email = input.email;
  if (input.cohortYear !== undefined) data.cohortYear = input.cohortYear;
  if (input.university !== undefined) data.university = input.university;
  if (input.faculty !== undefined) data.faculty = input.faculty;
  if (input.studyProgram !== undefined) data.studyProgram = input.studyProgram;
  if (input.concentration !== undefined) data.concentration = input.concentration;
  if (input.academicStatus !== undefined) data.academicStatus = input.academicStatus;
  if (input.role !== undefined) data.role = input.role;
  if (input.isActive !== undefined) {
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

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
  });

  return sanitizeUser(updated);
}

export async function deleteAdminUser(userId: string, actor: User) {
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

  await prisma.user.delete({
    where: { id: userId },
  });

  if (existing.verificationDocPath) {
    const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
    const targetPath = path.resolve(process.cwd(), existing.verificationDocPath);
    const rel = path.relative(uploadRoot, targetPath);
    if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
      await fs.promises.unlink(targetPath).catch(() => undefined);
    }
  }
}

export async function reviewUserVerification(
  userId: string,
  input: ReviewVerificationInput
) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
  });
  if (!existing) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const isApproved = input.decision === "APPROVE";
  const nextStatus = isApproved
    ? VerificationStatus.APPROVED
    : VerificationStatus.REJECTED;
  const nextNote = isApproved
    ? (input.note ?? null)
    : (input.note ??
      "Dokumen verifikasi ditolak. Silakan unggah ulang dokumen yang jelas.");

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        verificationStatus: nextStatus,
        isVerified: isApproved,
        verificationNote: nextNote,
        ...(isApproved && !existing.emailVerifiedAt
          ? { emailVerifiedAt: new Date() }
          : {}),
      },
    });

    await tx.notification.create({
      data: {
        userId: user.id,
        title: isApproved
          ? "Verifikasi Akun Disetujui"
          : "Verifikasi Akun Ditolak",
        detail: isApproved
          ? "Akun mahasiswa/alumni Anda telah diverifikasi oleh administrator."
          : `Verifikasi dokumen Anda ditolak: ${nextNote}`,
        linkUrl: "/profil",
      },
    });

    return user;
  });

  return sanitizeUser(updated);
}

export async function resolveVerificationDocument(userId: string, actor: User) {
  if (!isAdminRole(actor.role) && actor.id !== userId) {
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

export async function createRegistryEntry(input: CreateRegistryInput) {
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

  const created = await prisma.academicRegistry.create({
    data: {
      nim: input.nim,
      fullName: input.fullName,
      university: input.university,
      studyProgram: input.studyProgram,
      cohortYear: input.cohortYear,
      academicStatus: input.academicStatus,
    },
  });

  return {
    ...created,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function deleteRegistryEntry(id: string) {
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

  await prisma.academicRegistry.delete({
    where: { id },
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
    user.university,
    user.faculty,
    user.studyProgram,
    user.concentration ?? "",
    user.role,
    user.verificationStatus,
    user.emailVerifiedAt ? "Ya" : "Belum",
    user.isActive ? "Aktif" : "Nonaktif",
    user.roleTitle ?? "",
    user.company ?? "",
    user.city ?? "",
  ];
}

export async function exportUsersData(query: ExportUsersQueryInput) {
  const andFilters: Prisma.UserWhereInput[] = [];

  if (query.verificationStatus) {
    andFilters.push({ verificationStatus: query.verificationStatus });
  }
  if (query.cohort !== undefined) {
    andFilters.push({ cohortYear: query.cohort });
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
