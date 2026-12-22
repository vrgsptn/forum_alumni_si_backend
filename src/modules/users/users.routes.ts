import { Router } from "express";
import { requireAuth, requireVerifiedMember } from "../../middleware/auth";
import {
  avatarUpload,
  bannerUpload,
  verificationUpload,
} from "../../middleware/upload";
import {
  changePasswordController,
  deleteAvatarController,
  deleteBannerController,
  directoryController,
  getMeController,
  getRegistrationHistoryController,
  getUserAvatarController,
  getUserBannerController,
  publicUserController,
  resubmitVerificationController,
  updateMeController,
  updatePrivacyController,
  uploadAvatarController,
  uploadBannerController,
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
usersRouter.post(
  "/me/avatar",
  requireAuth,
  avatarUpload.single("avatar"),
  uploadAvatarController
);
usersRouter.delete("/me/avatar", requireAuth, deleteAvatarController);
usersRouter.post(
  "/me/banner",
  requireAuth,
  bannerUpload.single("banner"),
  uploadBannerController
);
usersRouter.delete("/me/banner", requireAuth, deleteBannerController);
usersRouter.get("/directory", requireAuth, requireVerifiedMember, directoryController);
usersRouter.get("/:id/avatar", requireAuth, getUserAvatarController);
usersRouter.get("/:id/banner", requireAuth, getUserBannerController);
usersRouter.get("/:id", requireAuth, publicUserController);
