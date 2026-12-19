import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { getParamId } from "../../utils/serializers";
import {
  createAnnouncementSchema,
  listAnnouncementsQuerySchema,
  updateAnnouncementSchema,
} from "./announcements.schema";
import {
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncementById,
  listAnnouncements,
  updateAnnouncement,
} from "./announcements.service";

export async function listAnnouncementsController(req: Request, res: Response) {
  const query = listAnnouncementsQuerySchema.parse(req.query);
  const result = await listAnnouncements(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function getAnnouncementByIdController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const announcement = await getAnnouncementById(id);

  return sendSuccess(res, 200, {
    data: announcement,
  });
}

export async function createAnnouncementController(req: Request, res: Response) {
  const parsed = createAnnouncementSchema.parse(req.body);
  const announcement = await createAnnouncement(
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 201, {
    data: announcement,
    message: "Pengumuman berhasil diterbitkan.",
  });
}

export async function updateAnnouncementController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = updateAnnouncementSchema.parse(req.body);
  const announcement = await updateAnnouncement(
    id,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: announcement,
    message: "Pengumuman berhasil diperbarui.",
  });
}

export async function deleteAnnouncementController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteAnnouncement(id, req.user!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: null,
    message: "Pengumuman berhasil dihapus.",
  });
}
