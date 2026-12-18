import { ChangeRequestType } from "@prisma/client";
import { z } from "zod";

export const createChangeRequestSchema = z.object({
  type: z.nativeEnum(ChangeRequestType, {
    message:
      "Tipe pengajuan harus PROFILE_UPDATE, ACADEMIC_CORRECTION, atau ACCOUNT_DELETION.",
  }),
  payload: z.record(z.string(), z.unknown()).default({}),
  reason: z
    .string()
    .trim()
    .min(10, "Alasan pengajuan minimal 10 karakter.")
    .max(2000, "Alasan pengajuan maksimal 2.000 karakter."),
});

export type CreateChangeRequestInput = z.infer<typeof createChangeRequestSchema>;
