import { Router } from "express";
import { optionalAuth, requireAdmin, requireAuth } from "../../middleware/auth";
import {
  createAnnouncementController,
  deleteAnnouncementController,
  listAnnouncementsController,
  updateAnnouncementController,
} from "./announcements.controller";

export const announcementsRouter = Router();

announcementsRouter.get("/", optionalAuth, listAnnouncementsController);
announcementsRouter.post(
  "/",
  requireAuth,
  requireAdmin,
  createAnnouncementController
);
announcementsRouter.patch(
  "/:id",
  requireAuth,
  requireAdmin,
  updateAnnouncementController
);
announcementsRouter.delete(
  "/:id",
  requireAuth,
  requireAdmin,
  deleteAnnouncementController
);
