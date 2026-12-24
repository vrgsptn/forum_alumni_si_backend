import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import { authRateLimiter, sensitiveAuthRateLimiter } from "../../middleware/rateLimit";
import { verificationUpload } from "../../middleware/upload";
import {
  adminLoginController,
  forgotPasswordController,
  keepAliveController,
  loginController,
  logoutController,
  meController,
  registerController,
  resendVerificationController,
  resetPasswordController,
  verifyEmailController,
} from "./auth.controller";

export const authRouter = Router();

authRouter.post(
  "/register",
  authRateLimiter,
  verificationUpload.single("verificationDocument"),
  registerController
);
authRouter.post("/verify-email", sensitiveAuthRateLimiter, verifyEmailController);
authRouter.post(
  "/resend-verification",
  sensitiveAuthRateLimiter,
  resendVerificationController
);
authRouter.post("/login", authRateLimiter, loginController);
authRouter.post("/admin-login", authRateLimiter, adminLoginController);
authRouter.post("/logout", logoutController);
authRouter.get("/me", requireAuth, meController);
authRouter.post("/keep-alive", requireAuth, keepAliveController);
authRouter.post("/forgot-password", sensitiveAuthRateLimiter, forgotPasswordController);
authRouter.post("/reset-password", sensitiveAuthRateLimiter, resetPasswordController);
