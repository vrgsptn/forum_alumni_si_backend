import { CommentTargetType } from "@prisma/client";
import { z } from "zod";

export const listCommentsQuerySchema = z.object({
  targetType: z.nativeEnum(CommentTargetType, {
    message: "targetType harus JOB, EVENT, atau ANNOUNCEMENT.",
  }),
  targetId: z.string().trim().min(1, "targetId wajib diisi."),
  sort: z.enum(["popular", "latest"]).default("popular"),
});

export const createCommentSchema = z.object({
  targetType: z.nativeEnum(CommentTargetType, {
    message: "targetType harus JOB, EVENT, atau ANNOUNCEMENT.",
  }),
  targetId: z.string().trim().min(1, "targetId wajib diisi."),
  content: z
    .string()
    .trim()
    .min(1, "Komentar tidak boleh kosong.")
    .max(5000, "Komentar maksimal 5.000 karakter."),
  parentId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const updateCommentSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "Komentar tidak boleh kosong.")
      .max(5000, "Komentar maksimal 5.000 karakter.")
      .optional(),
    isPinned: z.boolean().optional(),
  })
  .refine(
    (data) => data.content !== undefined || data.isPinned !== undefined,
    { message: "Minimal satu field harus diperbarui." }
  );

export type ListCommentsQueryInput = z.infer<typeof listCommentsQuerySchema>;
export type CreateCommentInput = z.infer<typeof createCommentSchema>;
export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;
