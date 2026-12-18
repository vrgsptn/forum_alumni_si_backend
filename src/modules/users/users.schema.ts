import { AcademicStatus } from "@prisma/client";
import { z } from "zod";
import { passwordPolicySchema } from "../auth/auth.schema";

const nullableText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null));

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120).optional(),
  roleTitle: nullableText(120),
  company: nullableText(120),
  concentration: nullableText(120),
  bio: nullableText(1000),
  phone: z
    .string()
    .trim()
    .max(30)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .refine((val) => val === null || /^[+\d\s()-]{6,30}$/.test(val), {
      message: "Format nomor telepon tidak valid.",
    }),
  linkedinUrl: z
    .string()
    .trim()
    .max(255)
    .optional()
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
    ),
  city: nullableText(100),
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
  search: z.string().trim().max(120).optional(),
  cohort: z.coerce.number().int().min(1990).max(2035).optional(),
  cohortYear: z.coerce.number().int().min(1990).max(2035).optional(),
  studyProgram: z.string().trim().max(120).optional(),
  concentration: z.string().trim().max(120).optional(),
  academicStatus: z.nativeEnum(AcademicStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type DirectoryQueryInput = z.infer<typeof directoryQuerySchema>;
