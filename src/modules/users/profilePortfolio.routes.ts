import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import {
  addMySkillsController,
  createMyCertificateController,
  createMyExperienceController,
  deleteMyCertificateController,
  deleteMyExperienceController,
  deleteMySkillController,
  listMyCertificatesController,
  listMyExperiencesController,
  listMySkillsController,
  updateMyCertificateController,
  updateMyExperienceController,
} from "./profilePortfolio.controller";

export const profilePortfolioRouter = Router();

// Certificates
profilePortfolioRouter.get("/me/certificates", requireAuth, listMyCertificatesController);
profilePortfolioRouter.post("/me/certificates", requireAuth, createMyCertificateController);
profilePortfolioRouter.patch(
  "/me/certificates/:id",
  requireAuth,
  updateMyCertificateController
);
profilePortfolioRouter.delete(
  "/me/certificates/:id",
  requireAuth,
  deleteMyCertificateController
);

// Experiences
profilePortfolioRouter.get("/me/experiences", requireAuth, listMyExperiencesController);
profilePortfolioRouter.post("/me/experiences", requireAuth, createMyExperienceController);
profilePortfolioRouter.patch(
  "/me/experiences/:id",
  requireAuth,
  updateMyExperienceController
);
profilePortfolioRouter.delete(
  "/me/experiences/:id",
  requireAuth,
  deleteMyExperienceController
);

// Skills
profilePortfolioRouter.get("/me/skills", requireAuth, listMySkillsController);
profilePortfolioRouter.post("/me/skills", requireAuth, addMySkillsController);
profilePortfolioRouter.delete("/me/skills/:id", requireAuth, deleteMySkillController);
