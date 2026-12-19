import type { NextFunction, Request, Response } from "express";
import { AccountStatus, VerificationStatus, type User } from "@prisma/client";
import { prisma } from "../config/db";
import { env } from "../config/env";
import type { AppPermission } from "../config/permissions";
import { resolveUserPermissions } from "../config/permissionStore";
import { sha256 } from "../utils/crypto";
import { AppError } from "../utils/response";

export function isVerifiedStatus(
  user: Pick<User, "verificationStatus" | "isVerified">
): boolean {
  return (
    user.verificationStatus === VerificationStatus.APPROVED &&
    user.isVerified === true
  );
}

async function resolveSession(req: Request): Promise<void> {
  const rawToken = req.cookies?.[env.SESSION_COOKIE_NAME];
  if (!rawToken || typeof rawToken !== "string") {
    return;
  }

  const tokenHash = sha256(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          permissionOverrides: {
            select: {
              permission: true,
              effect: true,
              reason: true,
              updatedAt: true,
            },
            orderBy: { updatedAt: "desc" },
          },
        },
      },
    },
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

  const { permissionOverrides, ...userEntity } = session.user;
  const resolved = await resolveUserPermissions(userEntity, permissionOverrides);

  req.user = userEntity;
  req.sessionId = session.id;
  req.permissions = new Set<AppPermission>(resolved.effectivePermissions);
  req.permissionList = resolved.effectivePermissions;
  req.rolePermissions = resolved.rolePermissions;
  req.permissionOverrides = resolved.overrides;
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

export function requireVerifiedMember(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan."));
  }
  if (req.permissions?.has("admin.access")) {
    return next();
  }
  if (!isVerifiedStatus(req.user)) {
    return next(
      new AppError(
        403,
        "VERIFICATION_REQUIRED",
        "Akun Anda belum terverifikasi. Lengkapi atau perbaiki data melalui halaman Profil hingga disetujui administrator.",
        {
          verificationStatus: req.user.verificationStatus,
          isVerified: req.user.isVerified,
        }
      )
    );
  }
  if (!req.permissions?.has("community.access")) {
    return next(
      new AppError(
        403,
        "COMMUNITY_ACCESS_RESTRICTED",
        "Akses portal komunitas pada akun Anda sedang dibatasi oleh administrator."
      )
    );
  }
  next();
}

export function requireAnyAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan."));
  }
  if (!req.permissions?.has("admin.access")) {
    return next(new AppError(403, "FORBIDDEN", "Akses khusus administrator."));
  }
  next();
}

export const requireAdmin = requireAnyAdmin;

export function requirePermission(permission: AppPermission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan."));
    }
    if (!req.permissions?.has(permission)) {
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

export function requireAnyPermission(...permissions: AppPermission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError(401, "UNAUTHORIZED", "Autentikasi diperlukan."));
    }
    const allowed = permissions.some((permission) => req.permissions?.has(permission));
    if (!allowed) {
      return next(
        new AppError(
          403,
          "FORBIDDEN",
          `Anda tidak memiliki izin (${permissions.join(" / ")}) untuk melakukan aksi ini.`
        )
      );
    }
    next();
  };
}
