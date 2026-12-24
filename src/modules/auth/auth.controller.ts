import fs from "node:fs";
import type { Request, Response } from "express";
import { VerificationStatus } from "@prisma/client";
import { z } from "zod";
import { env } from "../../config/env";
import { clearAllAuthCookies, getIdleTimeoutMs } from "../../middleware/auth";
import { AppError, sendSuccess } from "../../utils/response";
import { sanitizeUser } from "../../utils/userSerializer";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.schema";
import {
  forgotPassword,
  keepAliveSession,
  listMySessions,
  loginAdmin,
  loginUser,
  logoutAllOtherSessions,
  logoutSession,
  refreshAuthSession,
  registerUser,
  resendEmailVerification,
  resetPassword,
  revokeMySession,
  serializeSessionInfo,
  verifyUserEmail,
} from "./auth.service";

function getCookieOptions(maxAge?: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: env.NODE_ENV === "production",
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

function setAuthCookies(
  res: Response,
  tokens: {
    accessToken: string;
    accessTtlMs: number;
    rawRefreshToken: string;
    refreshTtlMs: number;
  }
) {
  res.cookie(
    env.SESSION_COOKIE_NAME,
    tokens.accessToken,
    getCookieOptions(tokens.accessTtlMs)
  );
  res.cookie(
    env.REFRESH_COOKIE_NAME,
    tokens.rawRefreshToken,
    getCookieOptions(tokens.refreshTtlMs)
  );
}

export async function registerController(req: Request, res: Response) {
  const uploadedFilePath = req.file ? req.file.path : null;
  try {
    const parsed = registerSchema.parse(req.body);
    const relativeDocPath = req.file ? `${env.UPLOAD_DIR}/${req.file.filename}` : null;
    const result = await registerUser(parsed, relativeDocPath);

    return sendSuccess(res, 201, {
      data: result,
      message:
        "Registrasi berhasil. Silakan verifikasi email Anda menggunakan kode OTP atau tautan yang dikirim.",
    });
  } catch (err) {
    if (uploadedFilePath) {
      await fs.promises.unlink(uploadedFilePath).catch(() => undefined);
    }
    throw err;
  }
}

export async function verifyEmailController(req: Request, res: Response) {
  const parsed = verifyEmailSchema.parse(req.body);
  const result = await verifyUserEmail(parsed);

  return sendSuccess(res, 200, {
    data: result,
    message:
      result.verificationStatus === VerificationStatus.APPROVED
        ? "Email berhasil diverifikasi dan status keanggotaan Anda otomatis disetujui."
        : "Email berhasil diverifikasi. Status keanggotaan Anda menunggu peninjauan tim verifikator.",
  });
}

export async function resendVerificationController(req: Request, res: Response) {
  const parsed = resendVerificationSchema.parse(req.body);
  const result = await resendEmailVerification(parsed);

  return sendSuccess(res, 200, {
    data: result,
    message: "Kode verifikasi baru telah dikirim ke email Anda.",
  });
}

export async function loginController(req: Request, res: Response) {
  const parsed = loginSchema.parse(req.body);
  const result = await loginUser(parsed, {
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  });

  setAuthCookies(res, result);

  return sendSuccess(res, 200, {
    data: {
      user: result.user,
      session: serializeSessionInfo(result.session),
    },
    message: "Login berhasil.",
  });
}

export async function adminLoginController(req: Request, res: Response) {
  const parsed = loginSchema.parse(req.body);
  const result = await loginAdmin(parsed, {
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  });

  setAuthCookies(res, result);

  return sendSuccess(res, 200, {
    data: {
      user: result.user,
      session: serializeSessionInfo(result.session),
    },
    message: "Login administrator berhasil.",
  });
}

export async function refreshController(req: Request, res: Response) {
  const rawRefreshToken = req.cookies?.[env.REFRESH_COOKIE_NAME];
  try {
    const result = await refreshAuthSession(
      typeof rawRefreshToken === "string" ? rawRefreshToken : undefined,
      {
        ipAddress: req.ip ?? null,
        userAgent: req.get("user-agent") ?? null,
      }
    );

    setAuthCookies(res, result);

    return sendSuccess(res, 200, {
      data: {
        user: result.user,
        session: serializeSessionInfo(result.session),
      },
      message: "Sesi berhasil diperbarui.",
    });
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 401) {
      clearAllAuthCookies(res);
    }
    throw err;
  }
}

export async function logoutController(req: Request, res: Response) {
  const rawAccessToken = req.cookies?.[env.SESSION_COOKIE_NAME];
  const rawRefreshToken = req.cookies?.[env.REFRESH_COOKIE_NAME];
  await logoutSession(
    typeof rawAccessToken === "string" ? rawAccessToken : undefined,
    typeof rawRefreshToken === "string" ? rawRefreshToken : undefined
  );

  clearAllAuthCookies(res);

  return sendSuccess(res, 200, {
    data: null,
    message: "Logout berhasil.",
  });
}

export async function listSessionsController(req: Request, res: Response) {
  const items = await listMySessions(req.user!.id, req.sessionId);
  return sendSuccess(res, 200, {
    data: { items },
  });
}

export async function revokeSessionController(req: Request, res: Response) {
  const { id } = z
    .object({ id: z.string().uuid("ID sesi tidak valid.") })
    .parse(req.params);

  const result = await revokeMySession(req.user!.id, id);
  if (id === req.sessionId) {
    clearAllAuthCookies(res);
  }

  return sendSuccess(res, 200, {
    data: result,
    message: "Sesi perangkat berhasil dicabut.",
  });
}

export async function logoutAllController(req: Request, res: Response) {
  const parsed = z
    .object({ includeCurrent: z.boolean().optional().default(false) })
    .parse(req.body ?? {});

  const result = await logoutAllOtherSessions(
    req.user!.id,
    req.sessionId,
    parsed.includeCurrent
  );

  if (parsed.includeCurrent) {
    clearAllAuthCookies(res);
  }

  return sendSuccess(res, 200, {
    data: result,
    message: parsed.includeCurrent
      ? "Seluruh sesi berhasil diakhiri."
      : "Seluruh perangkat lain berhasil dikeluarkan.",
  });
}

export async function meController(req: Request, res: Response) {
  return sendSuccess(res, 200, {
    data: {
      user: sanitizeUser(req.user!, {
        permissions: req.permissionList,
        rolePermissions: req.rolePermissions,
        permissionOverrides: req.permissionOverrides,
        overrideCount: req.permissionOverrides?.length,
      }),
      ...(req.sessionInfo
        ? { session: serializeSessionInfo(req.sessionInfo) }
        : {}),
    },
  });
}

export async function keepAliveController(req: Request, res: Response) {
  const idleTimeoutMs =
    req.sessionInfo?.idleTimeoutMs ?? getIdleTimeoutMs(req.permissions ?? new Set());
  const session = await keepAliveSession(req.sessionId!, idleTimeoutMs);

  return sendSuccess(res, 200, {
    data: { session: serializeSessionInfo(session) },
    message: "Sesi diperpanjang.",
  });
}

export async function forgotPasswordController(req: Request, res: Response) {
  const parsed = forgotPasswordSchema.parse(req.body);
  await forgotPassword(parsed);

  return sendSuccess(res, 200, {
    data: null,
    message:
      "Jika email terdaftar dan aktif, tautan reset password telah dikirim ke kotak masuk Anda.",
  });
}

export async function resetPasswordController(req: Request, res: Response) {
  const parsed = resetPasswordSchema.parse(req.body);
  await resetPassword(parsed);

  clearAllAuthCookies(res);

  return sendSuccess(res, 200, {
    data: null,
    message: "Password berhasil direset. Silakan login kembali.",
  });
}
