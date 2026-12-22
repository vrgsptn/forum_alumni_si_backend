import { SocialLinkPlatform } from "@prisma/client";
import { z } from "zod";

const MAX_LABEL_LEN = 100;
const MAX_URL_LEN = 500;

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .min(1, "URL wajib diisi.")
  .max(MAX_URL_LEN, `URL maksimal ${MAX_URL_LEN} karakter.`)
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Format URL tidak valid (gunakan http:// atau https://)." }
  );

const displayOrderSchema = z.coerce
  .number()
  .int("Urutan tampilan harus berupa bilangan bulat.")
  .min(0, "Urutan tampilan tidak boleh negatif.")
  .max(999, "Urutan tampilan maksimal 999.");

export const socialLinkCreateSchema = z.object({
  platform: z.nativeEnum(SocialLinkPlatform),
  label: z
    .string()
    .trim()
    .min(1, "Label wajib diisi.")
    .max(MAX_LABEL_LEN, `Label maksimal ${MAX_LABEL_LEN} karakter.`),
  url: safeHttpUrlSchema,
  displayOrder: displayOrderSchema.default(0),
});

export const socialLinkUpdateSchema = z
  .object({
    platform: z.nativeEnum(SocialLinkPlatform).optional(),
    label: z
      .string()
      .trim()
      .min(1, "Label wajib diisi.")
      .max(MAX_LABEL_LEN, `Label maksimal ${MAX_LABEL_LEN} karakter.`)
      .optional(),
    url: safeHttpUrlSchema.optional(),
    displayOrder: displayOrderSchema.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Minimal satu kolom harus diperbarui.",
  });

export const socialLinkIdParamSchema = z.object({
  id: z.string().cuid("ID link sosial tidak valid."),
});

export type SocialLinkCreateInput = z.infer<typeof socialLinkCreateSchema>;
export type SocialLinkUpdateInput = z.infer<typeof socialLinkUpdateSchema>;
export type SocialLinkIdParamInput = z.infer<typeof socialLinkIdParamSchema>;
