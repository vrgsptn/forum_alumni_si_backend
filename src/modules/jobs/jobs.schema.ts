import { z } from "zod";

const isValidHttpUrl = (val: string | null | undefined) => {
  if (val === null || val === undefined) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine(isValidHttpUrl, { message: "Format URL lamaran tidak valid." });

const patchOptionalUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .nullable()
  .transform((val) => {
    if (val === undefined) return undefined;
    return val && val.length > 0 ? val : null;
  })
  .refine(isValidHttpUrl, { message: "Format URL lamaran tidak valid." });

export const listJobsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  workMode: z.string().trim().max(60).optional(),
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

export const createJobSchema = z.object({
  roleTitle: z
    .string()
    .trim()
    .min(2, "Nama posisi minimal 2 karakter.")
    .max(150, "Nama posisi maksimal 150 karakter."),
  company: z
    .string()
    .trim()
    .min(2, "Nama perusahaan minimal 2 karakter.")
    .max(150, "Nama perusahaan maksimal 150 karakter."),
  workMode: z
    .string()
    .trim()
    .min(2, "Mode kerja wajib diisi.")
    .max(60, "Mode kerja maksimal 60 karakter."),
  location: z
    .string()
    .trim()
    .min(2, "Lokasi kerja minimal 2 karakter.")
    .max(150, "Lokasi kerja maksimal 150 karakter."),
  description: z
    .string()
    .trim()
    .min(10, "Deskripsi lowongan minimal 10 karakter.")
    .max(5000, "Deskripsi lowongan maksimal 5.000 karakter."),
  applicationUrl: optionalUrl,
});

export const updateJobSchema = z
  .object({
    roleTitle: z.string().trim().min(2).max(150).optional(),
    company: z.string().trim().min(2).max(150).optional(),
    workMode: z.string().trim().min(2).max(60).optional(),
    location: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    applicationUrl: patchOptionalUrl,
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.roleTitle !== undefined ||
      data.company !== undefined ||
      data.workMode !== undefined ||
      data.location !== undefined ||
      data.description !== undefined ||
      data.applicationUrl !== undefined ||
      data.isActive !== undefined,
    { message: "Minimal satu field harus diperbarui." }
  );

export type ListJobsQueryInput = z.infer<typeof listJobsQuerySchema>;
export type CreateJobInput = z.infer<typeof createJobSchema>;
export type UpdateJobInput = z.infer<typeof updateJobSchema>;
