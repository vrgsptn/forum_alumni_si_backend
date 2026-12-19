import { z } from "zod";

export const listThreadsQuerySchema = z.object({
  category: z.string().trim().max(120).optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(["latest", "popular"]).default("latest"),
  bookmarked: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (typeof val === "boolean") return val;
      if (!val) return false;
      const lower = val.trim().toLowerCase();
      return lower === "true" || lower === "1";
    }),
  mine: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (typeof val === "boolean") return val;
      if (!val) return false;
      const lower = val.trim().toLowerCase();
      return lower === "true" || lower === "1";
    }),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const listRepliesQuerySchema = z.object({
  sort: z.enum(["popular", "latest"]).default("popular"),
});

export const createThreadSchema = z.object({
  title: z
    .string()
    .trim()
    .min(10, "Judul diskusi minimal 10 karakter.")
    .max(200, "Judul diskusi maksimal 200 karakter."),
  categoryId: z.string().trim().min(1, "Kategori wajib dipilih."),
  body: z
    .string()
    .trim()
    .min(20, "Isi diskusi minimal 20 karakter.")
    .max(10000, "Isi diskusi maksimal 10.000 karakter."),
});

export const updateThreadSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(10, "Judul diskusi minimal 10 karakter.")
      .max(200, "Judul diskusi maksimal 200 karakter.")
      .optional(),
    categoryId: z.string().trim().min(1, "Kategori tidak valid.").optional(),
    body: z
      .string()
      .trim()
      .min(20, "Isi diskusi minimal 20 karakter.")
      .max(10000, "Isi diskusi maksimal 10.000 karakter.")
      .optional(),
    isPinned: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.categoryId !== undefined ||
      data.body !== undefined ||
      data.isPinned !== undefined,
    { message: "Minimal satu field harus diperbarui." }
  );

export const createReplySchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Balasan tidak boleh kosong.")
    .max(5000, "Balasan maksimal 5.000 karakter."),
  parentId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
});

export const updateReplySchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, "Balasan tidak boleh kosong.")
      .max(5000, "Balasan maksimal 5.000 karakter.")
      .optional(),
    isPinned: z.boolean().optional(),
  })
  .refine(
    (data) => data.content !== undefined || data.isPinned !== undefined,
    { message: "Minimal satu field harus diperbarui." }
  );

export type ListThreadsQueryInput = z.infer<typeof listThreadsQuerySchema>;
export type ListRepliesQueryInput = z.infer<typeof listRepliesQuerySchema>;
export type CreateThreadInput = z.infer<typeof createThreadSchema>;
export type UpdateThreadInput = z.infer<typeof updateThreadSchema>;
export type CreateReplyInput = z.infer<typeof createReplySchema>;
export type UpdateReplyInput = z.infer<typeof updateReplySchema>;
