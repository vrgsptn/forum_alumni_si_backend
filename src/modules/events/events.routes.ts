import { Router } from "express";
import { optionalAuth, requireAuth } from "../../middleware/auth";
import {
  createEventController,
  deleteEventController,
  listEventsController,
  toggleEventRsvpController,
  updateEventController,
} from "./events.controller";

export const eventsRouter = Router();

eventsRouter.get("/", optionalAuth, listEventsController);
eventsRouter.post("/", requireAuth, createEventController);
eventsRouter.patch("/:id", requireAuth, updateEventController);
eventsRouter.delete("/:id", requireAuth, deleteEventController);
eventsRouter.post("/:id/rsvp", requireAuth, toggleEventRsvpController);
