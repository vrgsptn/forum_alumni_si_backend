import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/response";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function buildAllowedOrigins(): Set<string> {
  const origins = new Set<string>([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ]);
  try {
    origins.add(new URL(env.FRONTEND_URL).origin);
  } catch {
    // Ignore malformed FRONTEND_URL fallback
  }
  return origins;
}

const ALLOWED_ORIGINS = buildAllowedOrigins();

function parseOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  const secFetchSite = req.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return next(
      new AppError(
        403,
        "CSRF_FORBIDDEN",
        "Permintaan lintas-asal ditolak oleh proteksi CSRF."
      )
    );
  }

  const originHeader = req.get("origin");
  if (originHeader) {
    const parsedOrigin = parseOrigin(originHeader);
    if (!parsedOrigin || !ALLOWED_ORIGINS.has(parsedOrigin)) {
      return next(
        new AppError(
          403,
          "CSRF_FORBIDDEN",
          "Origin permintaan tidak diizinkan."
        )
      );
    }
    return next();
  }

  const refererHeader = req.get("referer");
  if (refererHeader) {
    const parsedReferer = parseOrigin(refererHeader);
    if (!parsedReferer || !ALLOWED_ORIGINS.has(parsedReferer)) {
      return next(
        new AppError(
          403,
          "CSRF_FORBIDDEN",
          "Referer permintaan tidak diizinkan."
        )
      );
    }
    return next();
  }

  if (env.NODE_ENV === "test") {
    return next();
  }

  return next();
}
