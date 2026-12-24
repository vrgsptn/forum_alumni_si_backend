import { rateLimit } from "express-rate-limit";
import { env } from "../config/env";

const isTest = env.NODE_ENV === "test";

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: isTest ? 1000 : 600,
  skip: (req) => req.method === "GET" && req.path === "/auth/me",
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "RATE_LIMIT_EXCEEDED",
      message: "Terlalu banyak permintaan. Silakan coba lagi beberapa saat.",
    },
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1000 : 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "AUTH_RATE_LIMIT_EXCEEDED",
      message: "Terlalu banyak percobaan autentikasi. Silakan tunggu 15 menit.",
    },
  },
});

export const sensitiveAuthRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1000 : 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "AUTH_RATE_LIMIT_EXCEEDED",
      message: "Terlalu banyak permintaan verifikasi atau reset password.",
    },
  },
});

export const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isTest ? 1000 : 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "RATE_LIMIT_EXCEEDED",
      message: "Terlalu banyak permintaan pembaruan sesi. Silakan coba lagi nanti.",
    },
  },
});
