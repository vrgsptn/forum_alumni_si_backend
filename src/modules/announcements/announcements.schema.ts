import { AnnouncementCategory } from "@prisma/client";
import { z } from "zod";

export const listAnnouncementsQuerySchema = z.object({
  category: z.string().trim().max(60).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const createAnnouncementSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Judul pengumuman minimal 5 karakter.")
    .max(200, "Judul pengumuman maksimal 200 karakter."),
  category: z.nativeEnum(AnnouncementCategory, {
    message:
      "Kategori pengumuman harus Akademik, Beasiswa, Karir, Kemahasiswaan, atau Umum.",
  }),
  body: z
    .string()
    .trim()
    .min(10, "Isi pengumuman minimal 10 karakter.")
    .max(10000, "Isi pengumuman maksimal 10.000 karakter."),
  isPinned: z.boolean().optional().default(false),
  publishedAt: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: "Format tanggal publikasi tidak valid.",
    })
    .transform((val) => new Date(val))
    .optional(),
});

export const updateAnnouncementSchema = z
  .object({
    title: z.string().trim().min(5).max(200).optional(),
    category: z.nativeEnum(AnnouncementCategory).optional(),
    body: z.string().trim().min(10).max(10000).optional(),
    isPinned: z.boolean().optional(),
    publishedAt: z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: "Format tanggal publikasi tidak valid.",
      })
      .transform((val) => new Date(val))
      .optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.category !== undefined ||
      data.body !== undefined ||
      data.isPinned !== undefined ||
      data.publishedAt !== undefined,
    { message: "Minimal satu field harus diperbarui." }
  );

export type ListAnnouncementsQueryInput = z.infer<
  typeof listAnnouncementsQuerySchema
>;
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;
export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementSchema>;
