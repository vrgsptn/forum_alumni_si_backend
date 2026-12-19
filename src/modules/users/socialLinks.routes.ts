import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import {
  createMySocialLinkController,
  deleteMySocialLinkController,
  listMySocialLinksController,
  updateMySocialLinkController,
} from "./socialLinks.controller";

export const socialLinksRouter = Router();

socialLinksRouter.get("/me/social-links", requireAuth, listMySocialLinksController);
socialLinksRouter.post("/me/social-links", requireAuth, createMySocialLinkController);
socialLinksRouter.patch(
  "/me/social-links/:id",
  requireAuth,
  updateMySocialLinkController
);
socialLinksRouter.delete(
  "/me/social-links/:id",
  requireAuth,
  deleteMySocialLinkController
);
