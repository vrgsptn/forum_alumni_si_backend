import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { createChangeRequestSchema } from "./requests.schema";
import {
  createProfileChangeRequest,
  listMyChangeRequests,
} from "./requests.service";

export async function createChangeRequestController(
  req: Request,
  res: Response
) {
  const parsed = createChangeRequestSchema.parse(req.body);
  const created = await createProfileChangeRequest(
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 201, {
    data: created,
    message: "Pengajuan perubahan data berhasil dikirim.",
  });
}

export async function listMyChangeRequestsController(
  req: Request,
  res: Response
) {
  const items = await listMyChangeRequests(req.user!.id);

  return sendSuccess(res, 200, {
    data: items,
  });
}
