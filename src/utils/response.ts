import { Response } from "express";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export interface ApiSuccessOptions<T> {
  data: T;
  message?: string;
  meta?: Record<string, unknown>;
}

export function sendSuccess<T>(
  res: Response,
  statusCode: number,
  options: ApiSuccessOptions<T>
) {
  const payload: Record<string, unknown> = {
    success: true,
    data: options.data,
  };
  if (options.message !== undefined) {
    payload.message = options.message;
  }
  if (options.meta !== undefined) {
    payload.meta = options.meta;
  }
  return res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown
) {
  const errorPayload: Record<string, unknown> = {
    code,
    message,
  };
  if (details !== undefined) {
    errorPayload.details = details;
  }
  return res.status(statusCode).json({
    success: false,
    error: errorPayload,
  });
}
