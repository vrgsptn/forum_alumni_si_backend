import {
  AcademicStatus,
  AccountStatus,
  ChangeRequestStatus,
  ChangeRequestType,
  ModerationStatus,
  PermissionEffect,
  ReportStatus,
  ReportTargetType,
  Role,
  VerificationStatus,
} from "@prisma/client";
import { z } from "zod";

const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    schema.optional()
  );

const nullableText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null));

const optionalNullableText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .optional()
    .nullable()
    .transform((val) => {
      if (val === undefined) return undefined;
      return val && val.length > 0 ? val : null;
    });

export const periodQuerySchema = z.object({
  period: z.enum(["7d", "30d", "90d", "12m"]).default("30d"),
});

export const adminRegistrationsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: emptyToUndefined(z.nativeEnum(VerificationStatus)),
  studyProgram: z.string().trim().max(120).optional(),
  graduationYear: emptyToUndefined(z.coerce.number().int().min(1990).max(2040)),
  dateFrom: emptyToUndefined(
    z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), "Format dateFrom tidak valid.")
  ),
  dateTo: emptyToUndefined(
    z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), "Format dateTo tidak valid.")
  ),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const updateRegistrationStatusSchema = z
  .object({
    status: z.nativeEnum(VerificationStatus, {
      message:
        "Status verifikasi harus PENDING, UNDER_REVIEW, NEEDS_REVISION, APPROVED, atau REJECTED.",
    }),
    reason: optionalNullableText(1000),
    internalNote: optionalNullableText(1000),
  })
  .refine(
    (data) => {
      if (
        data.status === VerificationStatus.REJECTED ||
        data.status === VerificationStatus.NEEDS_REVISION
      ) {
        return Boolean(data.reason && data.reason.trim().length > 0);
      }
      return true;
    },
    {
      message:
        "Alasan/catatan wajib diisi saat menolak atau meminta revisi berkas.",
      path: ["reason"],
    }
  );

export const updateRegistrationNoteSchema = z.object({
  internalAdminNote: nullableText(1500),
});

export const adminUsersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  role: emptyToUndefined(z.nativeEnum(Role)),
  verificationStatus: emptyToUndefined(z.nativeEnum(VerificationStatus)),
  accountStatus: emptyToUndefined(z.nativeEnum(AccountStatus)),
  academicStatus: emptyToUndefined(z.nativeEnum(AcademicStatus)),
  studyProgram: z.string().trim().max(120).optional(),
  graduationYear: emptyToUndefined(z.coerce.number().int().min(1990).max(2040)),
  isActive: z.preprocess((val) => {
    if (val === undefined || val === null || val === "") return undefined;
    if (typeof val === "boolean") return val;
    if (typeof val === "string") {
      const lower = val.trim().toLowerCase();
      if (lower === "true" || lower === "1") return true;
      if (lower === "false" || lower === "0") return false;
    }
    return val;
  }, z.boolean().optional()),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminCreateUserSchema = z.object({
  nim: z
    .string()
    .trim()
    .regex(/^\d{8,14}$/, "NIM harus terdiri dari 8 sampai 14 digit angka."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Format email tidak valid.")
    .max(160),
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter.")
    .max(128, "Password maksimal 128 karakter."),
  cohortYear: z.coerce.number().int().min(1990).max(2035),
  graduationYear: z.coerce.number().int().min(1990).max(2040).optional().nullable(),
  university: z.string().trim().min(2).max(120).default("Universitas Widyatama"),
  faculty: z.string().trim().min(2).max(120).default("Fakultas Teknik"),
  studyProgram: z.string().trim().min(2).max(120).default("Sistem Informasi"),
  concentration: nullableText(120),
  academicStatus: z.nativeEnum(AcademicStatus).default(AcademicStatus.ALUMNI),
  role: z.nativeEnum(Role).default(Role.ALUMNI),
  roleTitle: nullableText(120),
  company: nullableText(120),
  city: nullableText(100),
  phone: nullableText(30),
  linkedinUrl: nullableText(255),
  bio: nullableText(1000),
  isVerified: z.boolean().optional(),
  verificationStatus: z.nativeEnum(VerificationStatus).optional(),
  accountStatus: z.nativeEnum(AccountStatus).optional(),
  isActive: z.boolean().optional().default(true),
  internalAdminNote: nullableText(1500),
});

export const adminUpdateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  nim: z
    .string()
    .trim()
    .regex(/^\d{8,14}$/, "NIM harus terdiri dari 8 sampai 14 digit angka.")
    .optional(),
  email: z.string().trim().toLowerCase().email().max(160).optional(),
  cohortYear: z.coerce.number().int().min(1990).max(2035).optional(),
  graduationYear: z.coerce.number().int().min(1990).max(2040).optional().nullable(),
  university: z.string().trim().min(2).max(120).optional(),
  faculty: z.string().trim().min(2).max(120).optional(),
  studyProgram: z.string().trim().min(2).max(120).optional(),
  concentration: optionalNullableText(120),
  academicStatus: z.nativeEnum(AcademicStatus).optional(),
  role: z.nativeEnum(Role).optional(),
  accountStatus: z.nativeEnum(AccountStatus).optional(),
  isActive: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  verificationStatus: z.nativeEnum(VerificationStatus).optional(),
  verificationNote: optionalNullableText(500),
  internalAdminNote: optionalNullableText(1500),
  roleTitle: optionalNullableText(120),
  company: optionalNullableText(120),
  city: optionalNullableText(100),
  phone: optionalNullableText(30),
  linkedinUrl: optionalNullableText(255),
  bio: optionalNullableText(1000),
  unlockAccount: z.boolean().optional(),
});

export const updateAccountStatusSchema = z.object({
  accountStatus: z.nativeEnum(AccountStatus, {
    message: "Status akun harus ACTIVE, INACTIVE, atau SUSPENDED.",
  }),
  reason: nullableText(500),
});

export const updateUserRoleSchema = z.object({
  role: z.nativeEnum(Role, {
    message: "Role pengguna tidak valid.",
  }),
  clearOverrides: z.boolean().optional().default(false),
});

export const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.string().trim().min(1)).max(100),
});

export const updateUserPermissionsSchema = z.object({
  overrides: z
    .array(
      z.object({
        permission: z.string().trim().min(1),
        effect: z.nativeEnum(PermissionEffect, {
          message: "Efek override harus GRANT atau REVOKE.",
        }),
        reason: nullableText(500),
      })
    )
    .max(100),
});

export const createAdminAccountSchema = z.object({
  nim: z
    .string()
    .trim()
    .regex(/^\d{8,14}$/, "NIM harus terdiri dari 8 sampai 14 digit angka."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Format email tidak valid.")
    .max(160),
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter.")
    .max(128, "Password maksimal 128 karakter."),
  role: z.enum([
    Role.SUPER_ADMIN,
    Role.ADMIN_VERIFIKATOR,
    Role.ADMIN_OPERATOR,
    Role.ADMIN_VIEWER,
  ]),
  roleTitle: nullableText(120),
});

export const reviewVerificationSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"], {
    message: "Keputusan verifikasi harus APPROVE atau REJECT.",
  }),
  note: nullableText(500),
});

export const adminChangeRequestsQuerySchema = z.object({
  status: emptyToUndefined(z.nativeEnum(ChangeRequestStatus)),
  type: emptyToUndefined(z.nativeEnum(ChangeRequestType)),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const reviewChangeRequestSchema = z.object({
  decision: z.enum(["UNDER_REVIEW", "APPROVED", "REJECTED"], {
    message: "Keputusan pengajuan harus UNDER_REVIEW, APPROVED, atau REJECTED.",
  }),
  reviewNote: nullableText(1000),
});

export const moderationJobsQuerySchema = z.object({
  moderationStatus: emptyToUndefined(z.nativeEnum(ModerationStatus)),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const moderateJobSchema = z.object({
  moderationStatus: z.enum(["APPROVED", "REJECTED", "ARCHIVED"], {
    message: "Status moderasi harus APPROVED, REJECTED, atau ARCHIVED.",
  }),
  moderationNote: nullableText(500),
});

export const moderationContentQuerySchema = moderationJobsQuerySchema;
export const moderateContentSchema = moderateJobSchema;

export const adminReportsQuerySchema = z.object({
  status: emptyToUndefined(z.nativeEnum(ReportStatus)),
  targetType: emptyToUndefined(z.nativeEnum(ReportTargetType)),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const reviewReportSchema = z.object({
  status: z.enum(["INVESTIGATING", "RESOLVED", "DISMISSED"], {
    message: "Status laporan harus INVESTIGATING, RESOLVED, atau DISMISSED.",
  }),
  resolutionNote: nullableText(1000),
});

export const auditLogsQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(80).optional(),
  actorId: z.string().trim().max(80).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const registryQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createRegistrySchema = z.object({
  nim: z
    .string()
    .trim()
    .regex(/^\d{8,14}$/, "NIM harus terdiri dari 8 sampai 14 digit angka."),
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120),
  university: z.string().trim().min(2).max(120).default("Universitas Widyatama"),
  studyProgram: z.string().trim().min(2).max(120).default("Sistem Informasi"),
  cohortYear: z.coerce.number().int().min(1990).max(2035),
  graduationYear: z.coerce.number().int().min(1990).max(2040).optional().nullable(),
  academicStatus: z.nativeEnum(AcademicStatus),
});

export const exportUsersQuerySchema = z.object({
  format: z.enum(["csv", "xlsx"]).default("csv"),
  verificationStatus: emptyToUndefined(z.nativeEnum(VerificationStatus)),
  accountStatus: emptyToUndefined(z.nativeEnum(AccountStatus)),
  cohort: emptyToUndefined(z.coerce.number().int().min(1990).max(2035)),
  graduationYear: emptyToUndefined(z.coerce.number().int().min(1990).max(2040)),
  academicStatus: emptyToUndefined(z.nativeEnum(AcademicStatus)),
  search: z.string().trim().max(120).optional(),
});

export type PeriodQueryInput = z.infer<typeof periodQuerySchema>;
export type AdminRegistrationsQueryInput = z.infer<
  typeof adminRegistrationsQuerySchema
>;
export type UpdateRegistrationStatusInput = z.infer<
  typeof updateRegistrationStatusSchema
>;
export type UpdateRegistrationNoteInput = z.infer<
  typeof updateRegistrationNoteSchema
>;
export type AdminUsersQueryInput = z.infer<typeof adminUsersQuerySchema>;
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;
export type UpdateAccountStatusInput = z.infer<typeof updateAccountStatusSchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;
export type UpdateRolePermissionsInput = z.infer<
  typeof updateRolePermissionsSchema
>;
export type UpdateUserPermissionsInput = z.infer<
  typeof updateUserPermissionsSchema
>;
export type CreateAdminAccountInput = z.infer<typeof createAdminAccountSchema>;
export type ReviewVerificationInput = z.infer<typeof reviewVerificationSchema>;
export type AdminChangeRequestsQueryInput = z.infer<
  typeof adminChangeRequestsQuerySchema
>;
export type ReviewChangeRequestInput = z.infer<typeof reviewChangeRequestSchema>;
export type ModerationJobsQueryInput = z.infer<typeof moderationJobsQuerySchema>;
export type ModerateJobInput = z.infer<typeof moderateJobSchema>;
export type ModerationContentQueryInput = z.infer<
  typeof moderationContentQuerySchema
>;
export type ModerateContentInput = z.infer<typeof moderateContentSchema>;
export type AdminReportsQueryInput = z.infer<typeof adminReportsQuerySchema>;
export type ReviewReportInput = z.infer<typeof reviewReportSchema>;
export type AuditLogsQueryInput = z.infer<typeof auditLogsQuerySchema>;
export type RegistryQueryInput = z.infer<typeof registryQuerySchema>;
export type CreateRegistryInput = z.infer<typeof createRegistrySchema>;
export type ExportUsersQueryInput = z.infer<typeof exportUsersQuerySchema>;
