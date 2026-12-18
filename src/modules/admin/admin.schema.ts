import { AcademicStatus, Role, VerificationStatus } from "@prisma/client";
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

export const adminUsersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  role: emptyToUndefined(z.nativeEnum(Role)),
  verificationStatus: emptyToUndefined(z.nativeEnum(VerificationStatus)),
  academicStatus: emptyToUndefined(z.nativeEnum(AcademicStatus)),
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
  isActive: z.boolean().optional().default(true),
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
  university: z.string().trim().min(2).max(120).optional(),
  faculty: z.string().trim().min(2).max(120).optional(),
  studyProgram: z.string().trim().min(2).max(120).optional(),
  concentration: nullableText(120),
  academicStatus: z.nativeEnum(AcademicStatus).optional(),
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  verificationStatus: z.nativeEnum(VerificationStatus).optional(),
  verificationNote: nullableText(500),
  roleTitle: nullableText(120),
  company: nullableText(120),
  city: nullableText(100),
  phone: nullableText(30),
  linkedinUrl: nullableText(255),
  bio: nullableText(1000),
  unlockAccount: z.boolean().optional(),
});

export const reviewVerificationSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"], {
    message: "Keputusan verifikasi harus APPROVE atau REJECT.",
  }),
  note: nullableText(500),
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
  academicStatus: z.nativeEnum(AcademicStatus),
});

export const exportUsersQuerySchema = z.object({
  format: z.enum(["csv", "xlsx"]).default("csv"),
  verificationStatus: emptyToUndefined(z.nativeEnum(VerificationStatus)),
  cohort: emptyToUndefined(z.coerce.number().int().min(1990).max(2035)),
  academicStatus: emptyToUndefined(z.nativeEnum(AcademicStatus)),
  search: z.string().trim().max(120).optional(),
});

export type AdminUsersQueryInput = z.infer<typeof adminUsersQuerySchema>;
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;
export type ReviewVerificationInput = z.infer<typeof reviewVerificationSchema>;
export type RegistryQueryInput = z.infer<typeof registryQuerySchema>;
export type CreateRegistryInput = z.infer<typeof createRegistrySchema>;
export type ExportUsersQueryInput = z.infer<typeof exportUsersQuerySchema>;
