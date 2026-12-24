import type { NextFunction, Request, Response } from "express";
import { AccountStatus, VerificationStatus, type User } from "@prisma/client";
import { prisma } from "../config/db";
import { env } from "../config/env";
import type { AppPermission } from "../config/permissions";
import { resolveUserPermissions } from "../config/permissionStore";
import { verifyAccessToken } from "../utils/jwt";
import { AppError } from "../utils/response";

export function isVerifiedStatus(
  user: Pick<User, "verificationStatus" | "isVerified">
): boolean {
  return (
    user.verificationStatus === VerificationStatus.APPROVED &&
    user.isVerified === true
  );
}

const ACTIVITY_TOUCH_INTERVAL_MS = 60 * 1000;

export function getIdleTimeoutMs(
  permissions: ReadonlySet<AppPermission>
): number {
  const minutes = permissions.has("admin.access")
    ? env.ADMIN_SESSION_IDLE_TIMEOUT_MINUTES
    : env.SESSION_IDLE_TIMEOUT_MINUTES;
  return minutes * 60 * 1000;
}

export function clearAllAuthCookies(res?: Response) {
  const opts = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: env.NODE_ENV === "production",
  };
  res?.clearCookie(env.SESSION_COOKIE_NAME, opts);
  res?.clearCookie(env.REFRESH_COOKIE_NAME, opts);
}

async function resolveSession(req: Request, res?: Response): Promise<void> {
  const rawAccessToken = req.cookies?.[env.SESSION_COOKIE_NAME];
  const rawRefreshToken = req.cookies?.[env.REFRESH_COOKIE_NAME];

  if (!rawAccessToken || typeof rawAccessToken !== "string") {
    if (rawRefreshToken && typeof rawRefreshToken === "string") {
      req.sessionExpiredReason = "ACCESS_TOKEN_EXPIRED";
    }
    return;
  }

  const verified = verifyAccessToken(rawAccessToken);
  if (verified.status === "expired") {
    req.sessionExpiredReason = "ACCESS_TOKEN_EXPIRED";
    return;
  }
  if (verified.status === "invalid") {
    req.sessionExpiredReason = "EXPIRED";
    return;
  }

  const { payload } = verified;
  const session = await prisma.session.findUnique({
    where: { id: payload.sid },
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

  if (
    !session ||
    session.userId !== payload.sub ||
    session.familyId !== payload.fid
  ) {
    req.sessionExpiredReason = "EXPIRED";
    return;
  }

  const now = new Date();
  if (
    session.expiresAt <= now ||
    session.user.accountStatus !== AccountStatus.ACTIVE ||
    !session.user.isActive
  ) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    clearAllAuthCookies(res);
    req.sessionExpiredReason = "EXPIRED";
    return;
  }

  const { permissionOverrides, ...userEntity } = session.user;
  const resolved = await resolveUserPermissions(userEntity, permissionOverrides);
  const permSet = new Set<AppPermission>(resolved.effectivePermissions);
  const idleTimeoutMs = getIdleTimeoutMs(permSet);

  if (session.lastActivityAt.getTime() + idleTimeoutMs <= now.getTime()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    clearAllAuthCookies(res);
    req.sessionExpiredReason = "IDLE_TIMEOUT";
    return;
  }

  let effectiveLastActivity = session.lastActivityAt;
  if (now.getTime() - session.lastActivityAt.getTime() >= ACTIVITY_TOUCH_INTERVAL_MS) {
    effectiveLastActivity = now;
    await prisma.session
      .update({
        where: { id: session.id },
        data: { lastActivityAt: now },
      })
      .catch(() => undefined);
  }

  req.user = userEntity;
  req.sessionId = session.id;
  req.permissions = permSet;
  req.permissionList = resolved.effectivePermissions;
  req.rolePermissions = resolved.rolePermissions;
  req.permissionOverrides = resolved.overrides;
  req.sessionInfo = {
    id: session.id,
    expiresAt: session.expiresAt,
    lastActivityAt: effectiveLastActivity,
    idleTimeoutMs,
    idleExpiresAt: new Date(effectiveLastActivity.getTime() + idleTimeoutMs),
    rememberMe: session.rememberMe,
  };
}

export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  try {
    await resolveSession(req, res);
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    await resolveSession(req, res);
    if (!req.user) {
      if (req.sessionExpiredReason === "ACCESS_TOKEN_EXPIRED") {
        return next(
          new AppError(
            401,
            "ACCESS_TOKEN_EXPIRED",
            "Token akses kedaluwarsa. Memperbarui sesi..."
          )
        );
      }
      if (req.sessionExpiredReason === "IDLE_TIMEOUT") {
        return next(
          new AppError(
            401,
            "SESSION_IDLE_TIMEOUT",
            "Sesi Anda berakhir karena tidak ada aktivitas. Silakan masuk kembali."
          )
        );
      }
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
