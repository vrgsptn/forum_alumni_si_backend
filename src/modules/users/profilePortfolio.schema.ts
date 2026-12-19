import { z } from "zod";
import { safeHttpUrlSchema } from "./socialLinks.schema";

const nullableText = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null))
    .optional();

const nullableHttpUrl = z
  .string()
  .trim()
  .nullable()
  .transform((val, ctx) => {
    if (val === null || val.length === 0) return null;
    const result = safeHttpUrlSchema.safeParse(val);
    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Format URL tidak valid (gunakan http:// atau https://).",
      });
      return z.NEVER;
    }
    return result.data;
  })
  .optional();

const parseDateValue = (val: unknown, ctx: z.RefinementCtx): Date | typeof z.NEVER => {
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Format tanggal tidak valid.",
      });
      return z.NEVER;
    }
    return val;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Format tanggal tidak valid.",
      });
      return z.NEVER;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Format tanggal tidak valid.",
      });
      return z.NEVER;
    }
    return parsed;
  }
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    message: "Format tanggal tidak valid.",
  });
  return z.NEVER;
};

const requiredDateSchema = z
  .union([z.date(), z.string()])
  .transform((val, ctx) => parseDateValue(val, ctx));

const nullableDateOptionalSchema = z
  .union([z.date(), z.string()])
  .nullable()
  .transform((val, ctx) => {
    if (val === null) return null;
    if (typeof val === "string" && val.trim().length === 0) return null;
    return parseDateValue(val, ctx);
  })
  .optional();

const displayOrderSchema = z.coerce
  .number()
  .int("Urutan tampilan harus berupa bilangan bulat.")
  .min(0, "Urutan tampilan tidak boleh negatif.")
  .max(999, "Urutan tampilan maksimal 999.");

export const portfolioIdParamSchema = z.object({
  id: z.string().uuid("ID item profil tidak valid."),
});

// ---------------------------------------------------------------------------
// Certificates
// ---------------------------------------------------------------------------

export const certificateCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Nama sertifikat minimal 2 karakter.")
      .max(160, "Nama sertifikat maksimal 160 karakter."),
    issuer: z
      .string()
      .trim()
      .min(2, "Penerbit sertifikat minimal 2 karakter.")
      .max(160, "Penerbit sertifikat maksimal 160 karakter."),
    issueDate: nullableDateOptionalSchema,
    expiryDate: nullableDateOptionalSchema,
    credentialId: nullableText(120),
    credentialUrl: nullableHttpUrl,
    description: nullableText(1000),
    displayOrder: displayOrderSchema.default(0),
  })
  .refine(
    (data) => {
      if (data.issueDate && data.expiryDate) {
        return data.expiryDate.getTime() >= data.issueDate.getTime();
      }
      return true;
    },
    {
      message: "Tanggal kedaluwarsa tidak boleh lebih awal dari tanggal terbit.",
      path: ["expiryDate"],
    }
  );

export const certificateUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Nama sertifikat minimal 2 karakter.")
      .max(160, "Nama sertifikat maksimal 160 karakter.")
      .optional(),
    issuer: z
      .string()
      .trim()
      .min(2, "Penerbit sertifikat minimal 2 karakter.")
      .max(160, "Penerbit sertifikat maksimal 160 karakter.")
      .optional(),
    issueDate: nullableDateOptionalSchema,
    expiryDate: nullableDateOptionalSchema,
    credentialId: nullableText(120),
    credentialUrl: nullableHttpUrl,
    description: nullableText(1000),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine(
    (data) => Object.values(data).some((v) => v !== undefined),
    { message: "Minimal satu kolom harus diperbarui." }
  )
  .refine(
    (data) => {
      if (data.issueDate && data.expiryDate) {
        return data.expiryDate.getTime() >= data.issueDate.getTime();
      }
      return true;
    },
    {
      message: "Tanggal kedaluwarsa tidak boleh lebih awal dari tanggal terbit.",
      path: ["expiryDate"],
    }
  );

// ---------------------------------------------------------------------------
// Experiences
// ---------------------------------------------------------------------------

export const experienceCreateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "Posisi/jabatan minimal 2 karakter.")
      .max(120, "Posisi/jabatan maksimal 120 karakter."),
    company: z
      .string()
      .trim()
      .min(2, "Nama perusahaan/organisasi minimal 2 karakter.")
      .max(160, "Nama perusahaan/organisasi maksimal 160 karakter."),
    employmentType: nullableText(60),
    location: nullableText(120),
    startDate: requiredDateSchema,
    endDate: nullableDateOptionalSchema,
    isCurrent: z.boolean().default(false),
    description: nullableText(1500),
    displayOrder: displayOrderSchema.default(0),
  })
  .refine(
    (data) => {
      if (!data.isCurrent && data.endDate) {
        return data.endDate.getTime() >= data.startDate.getTime();
      }
      return true;
    },
    {
      message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
      path: ["endDate"],
    }
  );

export const experienceUpdateSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "Posisi/jabatan minimal 2 karakter.")
      .max(120, "Posisi/jabatan maksimal 120 karakter.")
      .optional(),
    company: z
      .string()
      .trim()
      .min(2, "Nama perusahaan/organisasi minimal 2 karakter.")
      .max(160, "Nama perusahaan/organisasi maksimal 160 karakter.")
      .optional(),
    employmentType: nullableText(60),
    location: nullableText(120),
    startDate: requiredDateSchema.optional(),
    endDate: nullableDateOptionalSchema,
    isCurrent: z.boolean().optional(),
    description: nullableText(1500),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine(
    (data) => Object.values(data).some((v) => v !== undefined),
    { message: "Minimal satu kolom harus diperbarui." }
  )
  .refine(
    (data) => {
      if (data.isCurrent !== true && data.startDate && data.endDate) {
        return data.endDate.getTime() >= data.startDate.getTime();
      }
      return true;
    },
    {
      message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
      path: ["endDate"],
    }
  );

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

const skillNameSchema = z
  .string()
  .trim()
  .min(1, "Nama keahlian wajib diisi.")
  .max(60, "Nama keahlian maksimal 60 karakter.");

export const skillCreateSchema = z.union([
  z.object({
    name: skillNameSchema,
  }),
  z.object({
    names: z
      .array(skillNameSchema)
      .min(1, "Minimal satu keahlian harus diisi.")
      .max(40, "Maksimal 40 keahlian sekaligus."),
  }),
]);

export type CertificateCreateInput = z.infer<typeof certificateCreateSchema>;
export type CertificateUpdateInput = z.infer<typeof certificateUpdateSchema>;
export type ExperienceCreateInput = z.infer<typeof experienceCreateSchema>;
export type ExperienceUpdateInput = z.infer<typeof experienceUpdateSchema>;
export type SkillCreateInput = z.infer<typeof skillCreateSchema>;
