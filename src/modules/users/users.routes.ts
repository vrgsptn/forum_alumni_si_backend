import { Router } from "express";
import { optionalAuth, requireAuth } from "../../middleware/auth";
import { verificationUpload } from "../../middleware/upload";
import {
  changePasswordController,
  directoryController,
  getMeController,
  updateMeController,
  uploadVerificationDocumentController,
} from "./users.controller";

export const usersRouter = Router();

usersRouter.get("/me", requireAuth, getMeController);
usersRouter.patch("/me", requireAuth, updateMeController);
usersRouter.post("/me/change-password", requireAuth, changePasswordController);
usersRouter.post(
  "/me/verification-document",
  requireAuth,
  verificationUpload.fields([
    { name: "verificationDocument", maxCount: 1 },
    { name: "document", maxCount: 1 },
  ]),
  uploadVerificationDocumentController
);
usersRouter.get("/directory", optionalAuth, directoryController);
