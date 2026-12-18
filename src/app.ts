import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { checkDatabaseHealth } from "./config/db";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { apiRateLimiter } from "./middleware/rateLimit";
import { authRouter } from "./modules/auth/auth.routes";
import { usersRouter } from "./modules/users/users.routes";
import { sendError, sendSuccess } from "./utils/response";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
    })
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.get("/health", async (_req, res) => {
    try {
      await checkDatabaseHealth();
      return sendSuccess(res, 200, {
        data: {
          status: "ok",
          database: "connected",
          timestamp: new Date().toISOString(),
        },
      });
    } catch {
      return sendError(
        res,
        503,
        "DATABASE_UNAVAILABLE",
        "Koneksi database tidak tersedia."
      );
    }
  });

  app.use("/api", apiRateLimiter);

  app.use("/api/auth", authRouter);
  app.use("/api/users", usersRouter);

  // Feature module route mounts (to be wired by backend-features):
  // app.use("/api/categories", categoriesRouter);
  // app.use("/api/threads", threadsRouter);
  // app.use("/api/events", eventsRouter);
  // app.use("/api/jobs", jobsRouter);
  // app.use("/api/announcements", announcementsRouter);
  // app.use("/api/notifications", notificationsRouter);
  // app.use("/api/admin", adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
