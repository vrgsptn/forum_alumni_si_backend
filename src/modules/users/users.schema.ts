import { AcademicStatus } from "@prisma/client";
import { z } from "zod";
import { passwordPolicySchema } from "../auth/auth.schema";

const nullableText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .optional();

const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    schema.optional()
  );

const nullableGraduationYearSchema = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string" && val.trim() === "") return null;
    return val;
  },
  z.coerce
    .number()
    .int("Tahun lulus harus berupa bilangan bulat.")
    .min(1990, "Tahun lulus minimal 1990.")
    .max(2040, "Tahun lulus tidak valid.")
    .nullable()
    .optional()
);

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120).optional(),
  graduationYear: nullableGraduationYearSchema,
  roleTitle: nullableText(120),
  headline: nullableText(160),
  company: nullableText(120),
  concentration: nullableText(120),
  bio: nullableText(1000),
  phone: z
    .string()
    .trim()
    .max(30)
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .refine((val) => val === null || /^[+\d\s()-]{6,30}$/.test(val), {
      message: "Format nomor telepon tidak valid.",
    })
    .optional(),
  linkedinUrl: z
    .string()
    .trim()
    .max(255)
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .refine(
      (val) => {
        if (val === null) return true;
        try {
          const parsed = new URL(val);
          return parsed.protocol === "https:" || parsed.protocol === "http:";
        } catch {
          return false;
        }
      },
      { message: "Format URL LinkedIn tidak valid." }
    )
    .optional(),
  city: nullableText(100),
});

export const updatePrivacySchema = z
  .object({
    isVisibleInDirectory: z.boolean().optional(),
    showEmailInDirectory: z.boolean().optional(),
    showPhoneInDirectory: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.isVisibleInDirectory !== undefined ||
      data.showEmailInDirectory !== undefined ||
      data.showPhoneInDirectory !== undefined,
    { message: "Minimal satu pengaturan privasi harus diperbarui." }
  );

export const resubmitVerificationSchema = z.object({
  fullName: emptyToUndefined(z.string().trim().min(2).max(120)),
  nim: emptyToUndefined(
    z
      .string()
      .trim()
      .regex(/^\d{8,14}$/, "NIM harus terdiri dari 8 sampai 14 digit angka.")
  ),
  cohortYear: emptyToUndefined(z.coerce.number().int().min(1990).max(2035)),
  graduationYear: nullableGraduationYearSchema,
  university: emptyToUndefined(z.string().trim().min(2).max(120)),
  faculty: emptyToUndefined(z.string().trim().min(2).max(120)),
  studyProgram: emptyToUndefined(z.string().trim().min(2).max(120)),
  concentration: nullableText(120),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Password saat ini wajib diisi."),
    newPassword: passwordPolicySchema,
    confirmNewPassword: z.string().min(1, "Konfirmasi password baru wajib diisi."),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    message: "Konfirmasi password baru tidak cocok.",
    path: ["confirmNewPassword"],
  });

export const directoryQuerySchema = z.object({
  search: emptyToUndefined(z.string().trim().max(120)),
  cohort: emptyToUndefined(z.coerce.number().int().min(1990).max(2035)),
  cohortYear: emptyToUndefined(z.coerce.number().int().min(1990).max(2035)),
  graduationYear: emptyToUndefined(z.coerce.number().int().min(1990).max(2040)),
  studyProgram: emptyToUndefined(z.string().trim().max(120)),
  concentration: emptyToUndefined(z.string().trim().max(120)),
  academicStatus: emptyToUndefined(z.nativeEnum(AcademicStatus)),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdatePrivacyInput = z.infer<typeof updatePrivacySchema>;
export type ResubmitVerificationInput = z.infer<typeof resubmitVerificationSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type DirectoryQueryInput = z.infer<typeof directoryQuerySchema>;
