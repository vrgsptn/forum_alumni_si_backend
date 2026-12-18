import fs from "node:fs";
import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { getParamId } from "../../utils/serializers";
import {
  adminCreateUserSchema,
  adminUpdateUserSchema,
  adminUsersQuerySchema,
  createRegistrySchema,
  exportUsersQuerySchema,
  registryQuerySchema,
  reviewVerificationSchema,
} from "./admin.schema";
import {
  createAdminUser,
  createRegistryEntry,
  deleteAdminUser,
  deleteRegistryEntry,
  exportUsersData,
  getAdminStats,
  listAdminUsers,
  listRegistry,
  resolveVerificationDocument,
  reviewUserVerification,
  updateAdminUser,
} from "./admin.service";

export async function getAdminStatsController(_req: Request, res: Response) {
  const stats = await getAdminStats();
  return sendSuccess(res, 200, {
    data: stats,
  });
}

export async function listAdminUsersController(req: Request, res: Response) {
  const query = adminUsersQuerySchema.parse(req.query);
  const result = await listAdminUsers(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function createAdminUserController(req: Request, res: Response) {
  const parsed = adminCreateUserSchema.parse(req.body);
  const user = await createAdminUser(parsed);

  return sendSuccess(res, 201, {
    data: { user },
    message: "Pengguna baru berhasil ditambahkan.",
  });
}

export async function updateAdminUserController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = adminUpdateUserSchema.parse(req.body);
  const user = await updateAdminUser(id, parsed);

  return sendSuccess(res, 200, {
    data: { user },
    message: "Data pengguna berhasil diperbarui.",
  });
}

export async function deleteAdminUserController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteAdminUser(id, req.user!);

  return sendSuccess(res, 200, {
    data: null,
    message: "Pengguna berhasil dihapus.",
  });
}

export async function reviewVerificationController(req: Request, res: Response) {
  const userId = getParamId(req.params.userId);
  const parsed = reviewVerificationSchema.parse(req.body);
  const user = await reviewUserVerification(userId, parsed);

  return sendSuccess(res, 200, {
    data: { user },
    message:
      parsed.decision === "APPROVE"
        ? "Verifikasi akun disetujui."
        : "Verifikasi akun ditolak.",
  });
}

export async function getVerificationDocumentController(
  req: Request,
  res: Response
) {
  const userId = getParamId(req.params.userId);
  const doc = await resolveVerificationDocument(userId, req.user!);

  res.setHeader("Content-Type", doc.contentType);
  res.setHeader("Content-Disposition", `inline; filename="${doc.filename}"`);
  fs.createReadStream(doc.filePath).pipe(res);
}

export async function listRegistryController(req: Request, res: Response) {
  const query = registryQuerySchema.parse(req.query);
  const result = await listRegistry(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function createRegistryController(req: Request, res: Response) {
  const parsed = createRegistrySchema.parse(req.body);
  const entry = await createRegistryEntry(parsed);

  return sendSuccess(res, 201, {
    data: entry,
    message: "Data induk akademik berhasil ditambahkan.",
  });
}

export async function deleteRegistryController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteRegistryEntry(id);

  return sendSuccess(res, 200, {
    data: null,
    message: "Data induk akademik berhasil dihapus.",
  });
}

export async function exportUsersController(req: Request, res: Response) {
  const query = exportUsersQuerySchema.parse(req.query);
  const exported = await exportUsersData(query);

  res.setHeader("Content-Type", exported.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${exported.filename}"`
  );
  return res.status(200).send(exported.body);
}
