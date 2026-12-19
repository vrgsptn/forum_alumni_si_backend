import { Router } from "express";
import { requireAuth, requireVerifiedMember } from "../../middleware/auth";
import { verificationUpload } from "../../middleware/upload";
import {
  changePasswordController,
  directoryController,
  getMeController,
  getRegistrationHistoryController,
  publicUserController,
  resubmitVerificationController,
  updateMeController,
  updatePrivacyController,
  uploadVerificationDocumentController,
} from "./users.controller";

export const usersRouter = Router();

usersRouter.get("/me", requireAuth, getMeController);
usersRouter.patch("/me", requireAuth, updateMeController);
usersRouter.patch("/me/privacy", requireAuth, updatePrivacyController);
usersRouter.get(
  "/me/registration-history",
  requireAuth,
  getRegistrationHistoryController
);
usersRouter.patch(
  "/me/resubmit-verification",
  requireAuth,
  verificationUpload.fields([
    { name: "verificationDocument", maxCount: 1 },
    { name: "document", maxCount: 1 },
  ]),
  resubmitVerificationController
);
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
usersRouter.get("/directory", requireAuth, requireVerifiedMember, directoryController);
usersRouter.get("/:id", requireAuth, publicUserController);
