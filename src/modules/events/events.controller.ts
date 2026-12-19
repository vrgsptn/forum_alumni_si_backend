import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { getParamId } from "../../utils/serializers";
import {
  createEventSchema,
  listEventsQuerySchema,
  updateEventSchema,
} from "./events.schema";
import {
  createEvent,
  deleteEvent,
  getEventById,
  listEvents,
  toggleEventRsvp,
  updateEvent,
} from "./events.service";

export async function listEventsController(req: Request, res: Response) {
  const query = listEventsQuerySchema.parse(req.query);
  const events = await listEvents(query, req.user?.id);

  return sendSuccess(res, 200, {
    data: events,
  });
}

export async function getEventByIdController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const event = await getEventById(id, req.user!.id, req.permissions!);

  return sendSuccess(res, 200, {
    data: event,
  });
}

export async function createEventController(req: Request, res: Response) {
  const parsed = createEventSchema.parse(req.body);
  const event = await createEvent(
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 201, {
    data: event,
    message:
      event.moderationStatus === "PENDING"
        ? "Kegiatan dikirim dan menunggu persetujuan admin."
        : "Kegiatan berhasil dipublikasikan.",
  });
}

export async function updateEventController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = updateEventSchema.parse(req.body);
  const event = await updateEvent(
    id,
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: event,
    message: "Kegiatan berhasil diperbarui.",
  });
}

export async function deleteEventController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteEvent(id, req.user!, req.permissions!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: null,
    message: "Kegiatan berhasil dihapus.",
  });
}

export async function toggleEventRsvpController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const result = await toggleEventRsvp(id, req.user!.id, req.permissions);

  return sendSuccess(res, 200, {
    data: result,
  });
}
