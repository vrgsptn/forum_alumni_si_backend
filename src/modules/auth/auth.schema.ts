import { AcademicStatus } from "@prisma/client";
import { z } from "zod";

export const passwordPolicySchema = z
  .string()
  .min(8, "Password minimal 8 karakter.")
  .max(128, "Password maksimal 128 karakter.")
  .regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
    "Password harus mengandung huruf besar, huruf kecil, dan angka."
  );

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(120),
    nim: z
      .string()
      .trim()
      .regex(/^\d{8,14}$/, "NIM harus terdiri dari 8 sampai 14 digit angka."),
    cohortYear: z.coerce
      .number()
      .int("Tahun angkatan harus berupa bilangan bulat.")
      .min(1990, "Tahun angkatan minimal 1990.")
      .max(2035, "Tahun angkatan tidak valid."),
    graduationYear: z.preprocess(
      (val) => (val === "" || val === null || val === undefined ? undefined : val),
      z.coerce
        .number()
        .int("Tahun lulus harus berupa bilangan bulat.")
        .min(1990, "Tahun lulus minimal 1990.")
        .max(2040, "Tahun lulus tidak valid.")
        .optional()
        .nullable()
    ),
    university: z
      .string()
      .trim()
      .min(2, "Nama universitas minimal 2 karakter.")
      .max(120)
      .default("Universitas Widyatama"),
    faculty: z
      .string()
      .trim()
      .min(2, "Nama fakultas minimal 2 karakter.")
      .max(120)
      .default("Fakultas Teknik"),
    studyProgram: z
      .string()
      .trim()
      .min(2, "Program studi minimal 2 karakter.")
      .max(120)
      .default("Sistem Informasi"),
    concentration: z
      .string()
      .trim()
      .max(120)
      .optional()
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null)),
    academicStatus: z.preprocess(
      (val) => (val === "" || val === null || val === undefined ? undefined : val),
      z.nativeEnum(AcademicStatus).default(AcademicStatus.ALUMNI)
    ),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Format email tidak valid.")
      .max(160),
    password: passwordPolicySchema,
    confirmPassword: z.string().min(1, "Konfirmasi password wajib diisi."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Konfirmasi password tidak cocok.",
    path: ["confirmPassword"],
  })
  .refine(
    (data) =>
      data.graduationYear === undefined ||
      data.graduationYear === null ||
      data.graduationYear >= data.cohortYear,
    {
      message: "Tahun lulus tidak boleh lebih awal dari tahun angkatan.",
      path: ["graduationYear"],
    }
  );

export const verifyEmailSchema = z.union([
  z.object({
    email: z.string().trim().toLowerCase().email("Format email tidak valid."),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Kode OTP harus 6 digit angka."),
  }),
  z.object({
    token: z.string().trim().min(16, "Token verifikasi tidak valid."),
  }),
]);

export const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Format email tidak valid."),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Email atau NIM wajib diisi.").max(160),
  password: z.string().min(1, "Password wajib diisi.").max(128),
  rememberMe: z.boolean().optional().default(false),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("Format email tidak valid."),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, "Token reset password tidak valid."),
    password: passwordPolicySchema,
    confirmPassword: z.string().min(1, "Konfirmasi password wajib diisi."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Konfirmasi password tidak cocok.",
    path: ["confirmPassword"],
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
