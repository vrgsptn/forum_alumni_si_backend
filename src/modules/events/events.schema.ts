import { EventFormat } from "@prisma/client";
import { z } from "zod";

export const listEventsQuerySchema = z.object({
  mine: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (typeof val === "boolean") return val;
      if (!val) return false;
      const lower = val.trim().toLowerCase();
      return lower === "true" || lower === "1";
    }),
});

export const createEventSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Judul kegiatan minimal 3 karakter.")
    .max(200, "Judul kegiatan maksimal 200 karakter."),
  description: z
    .string()
    .trim()
    .min(10, "Deskripsi kegiatan minimal 10 karakter.")
    .max(5000, "Deskripsi kegiatan maksimal 5.000 karakter."),
  format: z.nativeEnum(EventFormat, {
    message: "Format kegiatan harus Luring, Daring, atau Hibrida.",
  }),
  location: z
    .string()
    .trim()
    .min(2, "Lokasi kegiatan minimal 2 karakter.")
    .max(255, "Lokasi kegiatan maksimal 255 karakter."),
  eventDate: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: "Format tanggal kegiatan tidak valid.",
    })
    .transform((val) => new Date(val)),
});

export const updateEventSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    format: z.nativeEnum(EventFormat).optional(),
    location: z.string().trim().min(2).max(255).optional(),
    eventDate: z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: "Format tanggal kegiatan tidak valid.",
      })
      .transform((val) => new Date(val))
      .optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.format !== undefined ||
      data.location !== undefined ||
      data.eventDate !== undefined,
    { message: "Minimal satu field harus diperbarui." }
  );

export type ListEventsQueryInput = z.infer<typeof listEventsQuerySchema>;
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
