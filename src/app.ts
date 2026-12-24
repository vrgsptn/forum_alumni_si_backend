import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { checkDatabaseHealth } from "./config/db";
import { env } from "./config/env";
import { csrfProtection } from "./middleware/csrf";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { apiRateLimiter } from "./middleware/rateLimit";
import { adminRouter } from "./modules/admin/admin.routes";
import { announcementsRouter } from "./modules/announcements/announcements.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { categoriesRouter } from "./modules/categories/categories.routes";
import { commentsRouter } from "./modules/comments/comments.routes";
import { eventsRouter } from "./modules/events/events.routes";
import { jobsRouter } from "./modules/jobs/jobs.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { reportsRouter } from "./modules/reports/reports.routes";
import { requestsRouter } from "./modules/requests/requests.routes";
import { threadsRouter } from "./modules/threads/threads.routes";
import { profilePortfolioRouter } from "./modules/users/profilePortfolio.routes";
import { socialLinksRouter } from "./modules/users/socialLinks.routes";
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

  const healthCheckHandler = async (
    _req: express.Request,
    res: express.Response
  ) => {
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
  };

  app.get("/health", healthCheckHandler);
  app.get("/api/health", healthCheckHandler);

  app.use("/api", apiRateLimiter);
  app.use("/api", csrfProtection);

  app.use("/api/auth", authRouter);
  app.use("/api/users", socialLinksRouter);
  app.use("/api/users", profilePortfolioRouter);
  app.use("/api/users", usersRouter);
  app.use("/api/categories", categoriesRouter);
  app.use("/api/threads", threadsRouter);
  app.use("/api/events", eventsRouter);
  app.use("/api/jobs", jobsRouter);
  app.use("/api/announcements", announcementsRouter);
  app.use("/api/comments", commentsRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/requests", requestsRouter);
  app.use("/api/reports", reportsRouter);
  app.use("/api/admin", adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
