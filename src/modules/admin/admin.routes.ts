import { Router } from "express";
import { requireAdmin, requireAuth } from "../../middleware/auth";
import {
  createAdminUserController,
  createRegistryController,
  deleteAdminUserController,
  deleteRegistryController,
  exportUsersController,
  getAdminStatsController,
  getVerificationDocumentController,
  listAdminUsersController,
  listRegistryController,
  reviewVerificationController,
  updateAdminUserController,
} from "./admin.controller";

export const adminRouter = Router();

// Document endpoint permits ADMIN or the document owner
adminRouter.get(
  "/verifications/:userId/document",
  requireAuth,
  getVerificationDocumentController
);

// All remaining admin endpoints require ADMIN role
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get("/stats", getAdminStatsController);
adminRouter.get("/users", listAdminUsersController);
adminRouter.post("/users", createAdminUserController);
adminRouter.patch("/users/:id", updateAdminUserController);
adminRouter.delete("/users/:id", deleteAdminUserController);
adminRouter.post("/verifications/:userId/review", reviewVerificationController);
adminRouter.get("/registry", listRegistryController);
adminRouter.post("/registry", createRegistryController);
adminRouter.delete("/registry/:id", deleteRegistryController);
adminRouter.get("/export/users", exportUsersController);
