import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import {
  socialLinkCreateSchema,
  socialLinkIdParamSchema,
  socialLinkUpdateSchema,
} from "./socialLinks.schema";
import {
  createMySocialLink,
  deleteMySocialLink,
  listMySocialLinks,
  updateMySocialLink,
} from "./socialLinks.service";

export async function listMySocialLinksController(
  req: Request,
  res: Response
) {
  const items = await listMySocialLinks(req.user!.id);
  return sendSuccess(res, 200, { data: items });
}

export async function createMySocialLinkController(
  req: Request,
  res: Response
) {
  const parsed = socialLinkCreateSchema.parse(req.body);
  const link = await createMySocialLink(req.user!.id, parsed);
  return sendSuccess(res, 201, {
    data: link,
    message: "Link sosial berhasil ditambahkan.",
  });
}

export async function updateMySocialLinkController(
  req: Request,
  res: Response
) {
  const { id } = socialLinkIdParamSchema.parse(req.params);
  const parsed = socialLinkUpdateSchema.parse(req.body);
  const link = await updateMySocialLink(req.user!.id, id, parsed);
  return sendSuccess(res, 200, {
    data: link,
    message: "Link sosial berhasil diperbarui.",
  });
}

export async function deleteMySocialLinkController(
  req: Request,
  res: Response
) {
  const { id } = socialLinkIdParamSchema.parse(req.params);
  await deleteMySocialLink(req.user!.id, id);
  return sendSuccess(res, 200, {
    data: { id },
    message: "Link sosial berhasil dihapus.",
  });
}
