import { ReportTargetType } from "@prisma/client";
import { z } from "zod";

export const createUserReportSchema = z.object({
  targetType: z.nativeEnum(ReportTargetType, {
    message:
      "Tipe target laporan harus THREAD, REPLY, JOB, USER, atau GENERAL_FEEDBACK.",
  }),
  targetId: z
    .string()
    .trim()
    .max(120)
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  subject: z
    .string()
    .trim()
    .min(4, "Subjek laporan minimal 4 karakter.")
    .max(200, "Subjek laporan maksimal 200 karakter."),
  description: z
    .string()
    .trim()
    .min(10, "Deskripsi laporan minimal 10 karakter.")
    .max(3000, "Deskripsi laporan maksimal 3.000 karakter."),
});

export type CreateUserReportInput = z.infer<typeof createUserReportSchema>;
