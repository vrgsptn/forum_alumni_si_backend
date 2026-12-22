import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "../config/env";
import { AppError, sendError } from "../utils/response";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(
    res,
    404,
    "NOT_FOUND",
    `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`
  );
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    return sendError(res, 400, "VALIDATION_ERROR", "Data input tidak valid.", fieldErrors);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return sendError(
        res,
        400,
        "FILE_TOO_LARGE",
        "Ukuran berkas melebihi batas maksimal yang diizinkan (maks. 3MB untuk foto profil, 5MB untuk banner/dokumen)."
      );
    }
    return sendError(res, 400, "UPLOAD_ERROR", err.message);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(
        res,
        409,
        "CONFLICT",
        "Data sudah terdaftar pada sistem.",
        err.meta
      );
    }
    if (err.code === "P2025") {
      return sendError(res, 404, "NOT_FOUND", "Data yang diminta tidak ditemukan.");
    }
  }

  if (err instanceof SyntaxError && "body" in err) {
    return sendError(res, 400, "INVALID_JSON", "Format JSON pada body tidak valid.");
  }

  if (env.NODE_ENV !== "test") {
    console.error("Unhandled error:", err);
  }

  return sendError(
    res,
    500,
    "INTERNAL_ERROR",
    "Terjadi kesalahan internal pada server."
  );
}
