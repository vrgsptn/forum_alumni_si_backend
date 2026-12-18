import { Router } from "express";
import { optionalAuth, requireAuth, requirePermission } from "../../middleware/auth";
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
  requirePermission("content.manage"),
  createAnnouncementController
);
announcementsRouter.patch(
  "/:id",
  requireAuth,
  requirePermission("content.manage"),
  updateAnnouncementController
);
announcementsRouter.delete(
  "/:id",
  requireAuth,
  requirePermission("content.manage"),
  deleteAnnouncementController
);
