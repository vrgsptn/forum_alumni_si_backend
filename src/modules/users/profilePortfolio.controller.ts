import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import {
  certificateCreateSchema,
  certificateUpdateSchema,
  experienceCreateSchema,
  experienceUpdateSchema,
  portfolioIdParamSchema,
  skillCreateSchema,
} from "./profilePortfolio.schema";
import {
  addMySkills,
  createMyCertificate,
  createMyExperience,
  deleteMyCertificate,
  deleteMyExperience,
  deleteMySkill,
  listMyCertificates,
  listMyExperiences,
  listMySkills,
  updateMyCertificate,
  updateMyExperience,
} from "./profilePortfolio.service";

// Certificates
export async function listMyCertificatesController(req: Request, res: Response) {
  const items = await listMyCertificates(req.user!.id);
  return sendSuccess(res, 200, { data: items });
}

export async function createMyCertificateController(req: Request, res: Response) {
  const parsed = certificateCreateSchema.parse(req.body);
  const certificate = await createMyCertificate(req.user!.id, parsed);
  return sendSuccess(res, 201, {
    data: certificate,
    message: "Sertifikat berhasil ditambahkan.",
  });
}

export async function updateMyCertificateController(req: Request, res: Response) {
  const { id } = portfolioIdParamSchema.parse(req.params);
  const parsed = certificateUpdateSchema.parse(req.body);
  const certificate = await updateMyCertificate(req.user!.id, id, parsed);
  return sendSuccess(res, 200, {
    data: certificate,
    message: "Sertifikat berhasil diperbarui.",
  });
}

export async function deleteMyCertificateController(req: Request, res: Response) {
  const { id } = portfolioIdParamSchema.parse(req.params);
  await deleteMyCertificate(req.user!.id, id);
  return sendSuccess(res, 200, {
    data: { id },
    message: "Sertifikat berhasil dihapus.",
  });
}

// Experiences
export async function listMyExperiencesController(req: Request, res: Response) {
  const items = await listMyExperiences(req.user!.id);
  return sendSuccess(res, 200, { data: items });
}

export async function createMyExperienceController(req: Request, res: Response) {
  const parsed = experienceCreateSchema.parse(req.body);
  const experience = await createMyExperience(req.user!.id, parsed);
  return sendSuccess(res, 201, {
    data: experience,
    message: "Pengalaman kerja berhasil ditambahkan.",
  });
}

export async function updateMyExperienceController(req: Request, res: Response) {
  const { id } = portfolioIdParamSchema.parse(req.params);
  const parsed = experienceUpdateSchema.parse(req.body);
  const experience = await updateMyExperience(req.user!.id, id, parsed);
  return sendSuccess(res, 200, {
    data: experience,
    message: "Pengalaman kerja berhasil diperbarui.",
  });
}

export async function deleteMyExperienceController(req: Request, res: Response) {
  const { id } = portfolioIdParamSchema.parse(req.params);
  await deleteMyExperience(req.user!.id, id);
  return sendSuccess(res, 200, {
    data: { id },
    message: "Pengalaman kerja berhasil dihapus.",
  });
}

// Skills
export async function listMySkillsController(req: Request, res: Response) {
  const items = await listMySkills(req.user!.id);
  return sendSuccess(res, 200, { data: items });
}

export async function addMySkillsController(req: Request, res: Response) {
  const parsed = skillCreateSchema.parse(req.body);
  const result = await addMySkills(req.user!.id, parsed);
  const statusCode = result.added.length > 0 ? 201 : 200;
  const message =
    result.added.length > 0
      ? `${result.added.length} keahlian berhasil ditambahkan.`
      : "Semua keahlian sudah ada di profil Anda.";
  return sendSuccess(res, statusCode, {
    data: result,
    message,
  });
}

export async function deleteMySkillController(req: Request, res: Response) {
  const { id } = portfolioIdParamSchema.parse(req.params);
  await deleteMySkill(req.user!.id, id);
  return sendSuccess(res, 200, {
    data: { id },
    message: "Keahlian berhasil dihapus.",
  });
}
