import type { NextFunction, Request, Response } from "express";
import { AccountStatus } from "@prisma/client";
import { prisma } from "../config/db";
import { env } from "../config/env";
import {
  hasPermission,
  isAdminRole,
  type AdminPermission,
} from "../config/permissions";
import { sha256 } from "../utils/crypto";
import { AppError } from "../utils/response";

async function resolveSession(req: Request): Promise<void> {
  const rawToken = req.cookies?.[env.SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== "string") {
    return;
  }

  const tokenHash = sha256(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session) {
    return;
  }

  if (
    session.expiresAt <= new Date() ||
    session.user.accountStatus !== AccountStatus.ACTIVE ||
    !session.user.isActive
  ) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return;
  }

  req.user = session.user;
  req.sessionId = session.id;
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    await resolveSession(req);
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    await resolveSession(req);
    if (!req.user) {
      return next(new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan."));
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAnyAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan."));
  }
  if (!isAdminRole(req.user.role)) {
    return next(new AppError(403, "FORBIDDEN", "Akses khusus administrator."));
  }
  next();
}

export const requireAdmin = requireAnyAdmin;

export function requirePermission(permission: AdminPermission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan."));
    }
    if (!hasPermission(req.user.role, permission)) {
      return next(
        new AppError(
          403,
          "FORBIDDEN",
          `Anda tidak memiliki izin (${permission}) untuk melakukan aksi ini.`
        )
      );
    }
    next();
  };
}
