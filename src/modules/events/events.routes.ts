import { Router } from "express";
import {
  requireAnyPermission,
  requireAuth,
  requireVerifiedMember,
} from "../../middleware/auth";
import {
  createEventController,
  deleteEventController,
  listEventsController,
  toggleEventRsvpController,
  updateEventController,
} from "./events.controller";

export const eventsRouter = Router();

eventsRouter.use(requireAuth, requireVerifiedMember);

eventsRouter.get("/", listEventsController);
eventsRouter.post(
  "/",
  requireAnyPermission("events.create", "content.manage"),
  createEventController
);
eventsRouter.patch("/:id", updateEventController);
eventsRouter.delete("/:id", deleteEventController);
eventsRouter.post("/:id/rsvp", toggleEventRsvpController);
