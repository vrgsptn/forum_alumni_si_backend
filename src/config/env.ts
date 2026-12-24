import crypto from "node:crypto";
import dotenv from "dotenv";

dotenv.config();

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseDomains(value: string | undefined): string[] {
  const raw = value && value.trim().length > 0 ? value : "widyatama.ac.id,.ac.id,.edu";
  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Missing required environment variable: DATABASE_URL");
}

const nodeEnv = process.env.NODE_ENV || "development";
const jwtAccessSecret =
  process.env.JWT_ACCESS_SECRET ||
  crypto
    .createHash("sha256")
    .update(`forum-alumni-si-jwt::${databaseUrl}`)
    .digest("hex");

if (nodeEnv === "production" && !process.env.JWT_ACCESS_SECRET) {
  console.warn(
    "[security] JWT_ACCESS_SECRET is not set in production; using derived fallback secret. Set a dedicated 32+ byte secret."
  );
}

export const env = {
  PORT: parseNumber(process.env.PORT, 4000),
  NODE_ENV: nodeEnv,
  FRONTEND_URL: (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/+$/, ""),
  DATABASE_URL: databaseUrl,
  SESSION_COOKIE_NAME: process.env.SESSION_COOKIE_NAME || "forum_alumni_session",
  REFRESH_COOKIE_NAME: process.env.REFRESH_COOKIE_NAME || "forum_alumni_refresh",
  ACCESS_TOKEN_TTL_MINUTES: parseNumber(process.env.ACCESS_TOKEN_TTL_MINUTES, 15),
  JWT_ACCESS_SECRET: jwtAccessSecret,
  SESSION_TTL_DAYS: parseNumber(process.env.SESSION_TTL_DAYS, 7),
  REMEMBER_ME_TTL_DAYS: parseNumber(process.env.REMEMBER_ME_TTL_DAYS, 30),
  SESSION_IDLE_TIMEOUT_MINUTES: parseNumber(
    process.env.SESSION_IDLE_TIMEOUT_MINUTES,
    30
  ),
  ADMIN_SESSION_IDLE_TIMEOUT_MINUTES: parseNumber(
    process.env.ADMIN_SESSION_IDLE_TIMEOUT_MINUTES,
    15
  ),
  ALLOWED_EMAIL_DOMAINS: parseDomains(process.env.ALLOWED_EMAIL_DOMAINS),
  MAIL_MODE: (process.env.MAIL_MODE || "dev-outbox").toLowerCase(),
  SMTP_HOST: process.env.SMTP_HOST || "",
  SMTP_PORT: parseNumber(process.env.SMTP_PORT, 587),
  SMTP_USER: process.env.SMTP_USER || "",
  SMTP_PASS: process.env.SMTP_PASS || "",
  SMTP_FROM:
    process.env.SMTP_FROM || "Forum Alumni SI Widyatama <no-reply@widyatama.ac.id>",
  UPLOAD_DIR: process.env.UPLOAD_DIR || "uploads",
} as const;
