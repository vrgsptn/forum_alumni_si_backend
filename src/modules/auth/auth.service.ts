import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import {
  AccountStatus,
  VerificationStatus,
  VerificationTokenType,
  type AcademicRegistry,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import type { AppPermission } from "../../config/permissions";
import { resolveUserPermissions } from "../../config/permissionStore";
import { getIdleTimeoutMs } from "../../middleware/auth";
import { recordAuditLog } from "../../utils/audit";
import {
  generateOtp6,
  generateRandomTokenHex,
  isAllowedEmailDomain,
  normalizeComparisonText,
  sha256,
} from "../../utils/crypto";
import { signAccessToken, verifyAccessToken } from "../../utils/jwt";
import {
  sendPasswordResetEmail,
  sendRegistrationApprovedEmail,
  sendRegistrationReceivedEmail,
  sendVerificationEmail,
} from "../../utils/mailer";
import { AppError } from "../../utils/response";
import { sanitizeUser } from "../../utils/userSerializer";
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from "./auth.schema";

const BCRYPT_ROUNDS = 12;
const EMAIL_VERIFICATION_TTL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCK_DURATION_MS = 15 * 60 * 1000;

function matchesAcademicRegistry(
  registry: AcademicRegistry | null,
  user: Pick<User, "nim" | "fullName" | "university">
): boolean {
  if (!registry) return false;
  return (
    registry.nim === user.nim &&
    normalizeComparisonText(registry.fullName) === normalizeComparisonText(user.fullName) &&
    normalizeComparisonText(registry.university) === normalizeComparisonText(user.university)
  );
}

async function createAndSendEmailVerification(user: {
  id: string;
  email: string;
  fullName: string;
}) {
  const otp = generateOtp6();
  const rawToken = generateRandomTokenHex(32);
  const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS);

  await prisma.verificationToken.create({
    data: {
      userId: user.id,
      type: VerificationTokenType.EMAIL_VERIFICATION,
      codeHash: sha256(otp),
      tokenHash: sha256(rawToken),
      targetEmail: user.email,
      expiresAt,
    },
  });

  const verificationUrl = `${env.FRONTEND_URL}/verify-email?token=${rawToken}`;
  await sendVerificationEmail({
    to: user.email,
    fullName: user.fullName,
    otp,
    verificationUrl,
  });
}

export interface SessionInfoPayload {
  id?: string;
  expiresAt: Date;
  lastActivityAt: Date;
  idleTimeoutMs: number;
  idleExpiresAt: Date;
  rememberMe: boolean;
}

export function serializeSessionInfo(info: SessionInfoPayload) {
  return {
    ...(info.id ? { id: info.id } : {}),
    expiresAt: info.expiresAt.toISOString(),
    lastActivityAt: info.lastActivityAt.toISOString(),
    idleTimeoutMs: info.idleTimeoutMs,
    idleExpiresAt: info.idleExpiresAt.toISOString(),
    rememberMe: info.rememberMe,
  };
}

export async function keepAliveSession(
  sessionId: string,
  idleTimeoutMs: number
): Promise<SessionInfoPayload> {
  const now = new Date();
  const updated = await prisma.session.update({
    where: { id: sessionId },
    data: { lastActivityAt: now },
  });
  return {
    id: updated.id,
    expiresAt: updated.expiresAt,
    lastActivityAt: updated.lastActivityAt,
    idleTimeoutMs,
    idleExpiresAt: new Date(updated.lastActivityAt.getTime() + idleTimeoutMs),
    rememberMe: updated.rememberMe,
  };
}

function assertAccountActiveForLogin(user: User) {
  if (user.accountStatus === AccountStatus.SUSPENDED) {
    throw new AppError(
      403,
      "ACCOUNT_SUSPENDED",
      "Akun Anda sedang ditangguhkan (suspended).",
      {
        suspendReason: user.suspendReason,
        suspendedAt: user.suspendedAt,
      }
    );
  }
  if (user.accountStatus === AccountStatus.INACTIVE || !user.isActive) {
    throw new AppError(
      403,
      "ACCOUNT_INACTIVE",
      "Akun Anda tidak aktif. Hubungi administrator program studi."
    );
  }
}

async function authenticateCredentialsAndCreateSession(
  input: LoginInput,
  metadata: { ipAddress: string | null; userAgent: string | null },
  options: { requireAdminRole: boolean }
) {
  const identifier = input.identifier.includes("@")
    ? input.identifier.toLowerCase()
    : input.identifier;

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier }, { nim: identifier }],
    },
  });

  if (!user) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Email/NIM atau password salah.");
  }

  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    throw new AppError(
      423,
      "ACCOUNT_LOCKED",
      "Akun terkunci sementara karena terlalu banyak percobaan login gagal.",
      { lockedUntil: user.lockedUntil }
    );
  }

  const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!isPasswordValid) {
    const nextAttempts =
      user.lockedUntil && user.lockedUntil <= now ? 1 : user.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= MAX_LOGIN_ATTEMPTS;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil: shouldLock ? new Date(Date.now() + LOGIN_LOCK_DURATION_MS) : null,
      },
    });

    throw new AppError(401, "INVALID_CREDENTIALS", "Email/NIM atau password salah.");
  }

  assertAccountActiveForLogin(user);

  const resolvedPermissions = await resolveUserPermissions(user);

  if (
    options.requireAdminRole &&
    !resolvedPermissions.effectivePermissions.includes("admin.access")
  ) {
    await recordAuditLog({
      actor: user,
      action: "ADMIN_LOGIN_DENIED",
      targetType: "AUTH",
      targetId: user.id,
      summary: `Percobaan login admin ditolak untuk akun tanpa izin admin.access (${user.email}).`,
      ipAddress: metadata.ipAddress,
    });
    throw new AppError(
      403,
      "ADMIN_REQUIRED",
      "Akun ini tidak memiliki hak akses administrator."
    );
  }

  if (!user.emailVerifiedAt) {
    throw new AppError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Email belum diverifikasi. Silakan masukkan kode OTP atau cek kotak masuk Anda.",
      { email: user.email }
    );
  }

  const familyId = crypto.randomUUID();
  const rawRefreshToken = generateRandomTokenHex(32);
  const refreshTokenHash = sha256(rawRefreshToken);
  const ttlDays = input.rememberMe ? env.REMEMBER_ME_TTL_DAYS : env.SESSION_TTL_DAYS;
  const refreshTtlMs = ttlDays * 24 * 60 * 60 * 1000;
  const accessTtlMs = env.ACCESS_TOKEN_TTL_MINUTES * 60 * 1000;
  const expiresAt = new Date(now.getTime() + refreshTtlMs);
  const idleTimeoutMs = getIdleTimeoutMs(
    new Set<AppPermission>(resolvedPermissions.effectivePermissions)
  );
  const idleExpiresAt = new Date(now.getTime() + idleTimeoutMs);

  const { updatedUser, createdSession } = await prisma.$transaction(async (tx) => {
    const savedUser = await tx.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
    });
    const savedSession = await tx.session.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: refreshTokenHash,
        rememberMe: input.rememberMe,
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        lastActivityAt: now,
        expiresAt,
      },
    });
    await tx.refreshToken.create({
      data: {
        sessionId: savedSession.id,
        userId: user.id,
        familyId,
        tokenHash: refreshTokenHash,
        expiresAt,
      },
    });
    return { updatedUser: savedUser, createdSession: savedSession };
  });

  const accessToken = signAccessToken(
    { sub: updatedUser.id, sid: createdSession.id, fid: familyId },
    env.ACCESS_TOKEN_TTL_MINUTES * 60
  );

  if (options.requireAdminRole) {
    await recordAuditLog({
      actor: updatedUser,
      action: "ADMIN_LOGIN",
      targetType: "AUTH",
      targetId: updatedUser.id,
      summary: `Admin ${updatedUser.email} (${updatedUser.role}) masuk ke dashboard admin.`,
      ipAddress: metadata.ipAddress,
    });
  }

  return {
    user: sanitizeUser(updatedUser, {
      permissions: resolvedPermissions.effectivePermissions,
      rolePermissions: resolvedPermissions.rolePermissions,
      permissionOverrides: resolvedPermissions.overrides,
      overrideCount: resolvedPermissions.overrides.length,
    }),
    accessToken,
    accessTtlMs,
    rawRefreshToken,
    refreshTtlMs,
    expiresAt,
    session: {
      id: createdSession.id,
      expiresAt,
      lastActivityAt: now,
      idleTimeoutMs,
      idleExpiresAt,
      rememberMe: input.rememberMe,
    },
  };
}

export async function registerUser(
  input: RegisterInput,
  verificationDocPath: string | null
) {
  if (!isAllowedEmailDomain(input.email, env.ALLOWED_EMAIL_DOMAINS)) {
    throw new AppError(
      400,
      "EMAIL_DOMAIN_NOT_ALLOWED",
      `Domain email tidak diizinkan. Gunakan domain kampus yang valid (${env.ALLOWED_EMAIL_DOMAINS.join(", ")}).`
    );
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ email: input.email }, { nim: input.nim }],
    },
    select: { id: true, email: true, nim: true },
  });

  if (existing) {
    const isEmailDuplicate = existing.email === input.email;
    throw new AppError(
      409,
      "DUPLICATE_ACCOUNT",
      isEmailDuplicate
        ? "Email sudah terdaftar pada sistem."
        : "NIM sudah terdaftar pada sistem."
    );
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        nim: input.nim,
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        cohortYear: input.cohortYear,
        graduationYear: input.graduationYear ?? null,
        university: input.university,
        faculty: input.faculty,
        studyProgram: input.studyProgram,
        concentration: input.concentration,
        academicStatus: input.academicStatus,
        emailVerifiedAt: null,
        isVerified: false,
        verificationStatus: VerificationStatus.PENDING,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
        verificationDocPath,
      },
    });

    await tx.registrationStatusHistory.create({
      data: {
        userId: created.id,
        fromStatus: null,
        toStatus: VerificationStatus.PENDING,
        reason: "Registrasi akun baru diajukan.",
      },
    });

    return created;
  });

  await createAndSendEmailVerification({
    id: user.id,
    email: user.email,
    fullName: user.fullName,
  });

  const [registry, resolvedPermissions] = await Promise.all([
    prisma.academicRegistry.findUnique({
      where: { nim: user.nim },
    }),
    resolveUserPermissions(user, []),
  ]);

  return {
    user: sanitizeUser(user, {
      permissions: resolvedPermissions.effectivePermissions,
      rolePermissions: resolvedPermissions.rolePermissions,
      permissionOverrides: resolvedPermissions.overrides,
      overrideCount: resolvedPermissions.overrides.length,
    }),
    requiresEmailVerification: true,
    registryMatched: matchesAcademicRegistry(registry, user),
  };
}

export async function verifyUserEmail(input: VerifyEmailInput) {
  const now = new Date();
  let matchedTokenId: string;
  let targetUserId: string;

  if ("token" in input) {
    const tokenRecord = await prisma.verificationToken.findUnique({
      where: { tokenHash: sha256(input.token) },
    });

    if (
      !tokenRecord ||
      tokenRecord.type !== VerificationTokenType.EMAIL_VERIFICATION ||
      tokenRecord.consumedAt !== null ||
      tokenRecord.expiresAt <= now
    ) {
      throw new AppError(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Tautan verifikasi tidak valid atau sudah kedaluwarsa."
      );
    }

    matchedTokenId = tokenRecord.id;
    targetUserId = tokenRecord.userId;
  } else {
    const tokenRecord = await prisma.verificationToken.findFirst({
      where: {
        targetEmail: input.email,
        type: VerificationTokenType.EMAIL_VERIFICATION,
        consumedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!tokenRecord || tokenRecord.expiresAt <= now) {
      throw new AppError(
        400,
        "INVALID_OR_EXPIRED_TOKEN",
        "Kode OTP tidak ditemukan atau sudah kedaluwarsa."
      );
    }

    if (tokenRecord.attempts >= MAX_OTP_ATTEMPTS) {
      throw new AppError(
        429,
        "TOO_MANY_OTP_ATTEMPTS",
        "Batas percobaan kode OTP terlampaui. Silakan kirim ulang kode verifikasi."
      );
    }

    if (!tokenRecord.codeHash || sha256(input.otp) !== tokenRecord.codeHash) {
      const updated = await prisma.verificationToken.update({
        where: { id: tokenRecord.id },
        data: { attempts: { increment: 1 } },
      });
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - updated.attempts);
      throw new AppError(400, "INVALID_OTP", "Kode OTP tidak sesuai.", {
        remainingAttempts: remaining,
      });
    }

    matchedTokenId = tokenRecord.id;
    targetUserId = tokenRecord.userId;
  }

  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
  });

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const registry = await prisma.academicRegistry.findUnique({
    where: { nim: user.nim },
  });

  const alreadyApproved =
    user.verificationStatus === VerificationStatus.APPROVED && user.isVerified;
  const isRegistryMatched = matchesAcademicRegistry(registry, user);
  const nextIsVerified = alreadyApproved || isRegistryMatched;
  const nextStatus = nextIsVerified
    ? VerificationStatus.APPROVED
    : VerificationStatus.PENDING;

  const updatedUser = await prisma.$transaction(async (tx) => {
    await tx.verificationToken.updateMany({
      where: {
        userId: user.id,
        type: VerificationTokenType.EMAIL_VERIFICATION,
        consumedAt: null,
      },
      data: { consumedAt: now },
    });

    await tx.verificationToken.update({
      where: { id: matchedTokenId },
      data: { consumedAt: now },
    });

    const saved = await tx.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: user.emailVerifiedAt ?? now,
        isVerified: nextIsVerified,
        verificationStatus: nextStatus,
      },
    });

    if (!alreadyApproved && isRegistryMatched) {
      await tx.registrationStatusHistory.create({
        data: {
          userId: user.id,
          fromStatus: user.verificationStatus,
          toStatus: VerificationStatus.APPROVED,
          reason: "Terverifikasi otomatis melalui pencocokan AcademicRegistry.",
        },
      });
    } else if (!alreadyApproved && user.verificationStatus !== VerificationStatus.PENDING) {
      await tx.registrationStatusHistory.create({
        data: {
          userId: user.id,
          fromStatus: user.verificationStatus,
          toStatus: VerificationStatus.PENDING,
          reason: "Email terverifikasi; menunggu peninjauan verifikator.",
        },
      });
    }

    return saved;
  });

  if (nextIsVerified) {
    await sendRegistrationApprovedEmail({
      to: updatedUser.email,
      fullName: updatedUser.fullName,
    });
  } else {
    await sendRegistrationReceivedEmail({
      to: updatedUser.email,
      fullName: updatedUser.fullName,
    });
  }

  const resolvedPermissions = await resolveUserPermissions(updatedUser);

  return {
    user: sanitizeUser(updatedUser, {
      permissions: resolvedPermissions.effectivePermissions,
      rolePermissions: resolvedPermissions.rolePermissions,
      permissionOverrides: resolvedPermissions.overrides,
      overrideCount: resolvedPermissions.overrides.length,
    }),
    verificationStatus: updatedUser.verificationStatus,
    registryMatched: isRegistryMatched,
  };
}

export async function resendEmailVerification(input: ResendVerificationInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Email belum terdaftar.");
  }

  if (user.emailVerifiedAt !== null) {
    throw new AppError(400, "ALREADY_VERIFIED", "Email akun ini sudah terverifikasi.");
  }

  const latestToken = await prisma.verificationToken.findFirst({
    where: {
      userId: user.id,
      type: VerificationTokenType.EMAIL_VERIFICATION,
    },
    orderBy: { createdAt: "desc" },
  });

  if (latestToken) {
    const elapsedMs = Date.now() - latestToken.createdAt.getTime();
    if (elapsedMs < RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
      throw new AppError(
        429,
        "RESEND_COOLDOWN",
        `Mohon tunggu ${retryAfterSeconds} detik sebelum mengirim ulang kode verifikasi.`,
        { retryAfterSeconds }
      );
    }
  }

  await prisma.verificationToken.updateMany({
    where: {
      userId: user.id,
      type: VerificationTokenType.EMAIL_VERIFICATION,
      consumedAt: null,
    },
    data: { consumedAt: new Date() },
  });

  await createAndSendEmailVerification({
    id: user.id,
    email: user.email,
    fullName: user.fullName,
  });

  return {
    email: user.email,
    cooldownSeconds: RESEND_COOLDOWN_MS / 1000,
  };
}

export async function loginUser(
  input: LoginInput,
  metadata: { ipAddress: string | null; userAgent: string | null }
) {
  return authenticateCredentialsAndCreateSession(input, metadata, {
    requireAdminRole: false,
  });
}

export async function loginAdmin(
  input: LoginInput,
  metadata: { ipAddress: string | null; userAgent: string | null }
) {
  return authenticateCredentialsAndCreateSession(input, metadata, {
    requireAdminRole: true,
  });
}

export async function refreshAuthSession(
  rawRefreshToken: string | undefined,
  metadata: { ipAddress: string | null; userAgent: string | null }
) {
  if (!rawRefreshToken || typeof rawRefreshToken !== "string") {
    throw new AppError(
      401,
      "REFRESH_TOKEN_MISSING",
      "Token pembaruan sesi tidak ditemukan. Silakan masuk kembali."
    );
  }

  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(rawRefreshToken) },
    include: {
      session: true,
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

  if (!record) {
    throw new AppError(
      401,
      "INVALID_REFRESH_TOKEN",
      "Sesi tidak valid atau telah dicabut. Silakan masuk kembali."
    );
  }

  // Reuse detection: replay of an already-rotated token compromises the entire family
  if (record.revokedAt !== null) {
    await prisma.session
      .deleteMany({ where: { familyId: record.familyId } })
      .catch(() => undefined);

    await recordAuditLog({
      actor: record.user,
      action: "REFRESH_TOKEN_REUSE_DETECTED",
      targetType: "AUTH",
      targetId: record.userId,
      summary: `Penggunaan ulang refresh token terdeteksi untuk ${record.user.email}; seluruh sesi dalam familyId ${record.familyId} dihentikan.`,
      ipAddress: metadata.ipAddress,
    }).catch(() => undefined);

    throw new AppError(
      401,
      "TOKEN_REUSE_DETECTED",
      "Aktivitas token mencurigakan terdeteksi. Sesi dihentikan demi keamanan."
    );
  }

  const now = new Date();
  if (
    record.expiresAt <= now ||
    record.session.expiresAt <= now ||
    record.user.accountStatus !== AccountStatus.ACTIVE ||
    !record.user.isActive
  ) {
    await prisma.session
      .delete({ where: { id: record.sessionId } })
      .catch(() => undefined);
    throw new AppError(
      401,
      "REFRESH_TOKEN_EXPIRED",
      "Sesi Anda telah berakhir. Silakan masuk kembali."
    );
  }

  const { permissionOverrides, ...userEntity } = record.user;
  const resolved = await resolveUserPermissions(userEntity, permissionOverrides);
  const permSet = new Set<AppPermission>(resolved.effectivePermissions);
  const idleTimeoutMs = getIdleTimeoutMs(permSet);

  if (record.session.lastActivityAt.getTime() + idleTimeoutMs <= now.getTime()) {
    await prisma.session
      .delete({ where: { id: record.sessionId } })
      .catch(() => undefined);
    throw new AppError(
      401,
      "SESSION_IDLE_TIMEOUT",
      "Sesi Anda berakhir karena tidak ada aktivitas. Silakan masuk kembali."
    );
  }

  const newRawRefreshToken = generateRandomTokenHex(32);
  const newTokenHash = sha256(newRawRefreshToken);
  const accessTtlMs = env.ACCESS_TOKEN_TTL_MINUTES * 60 * 1000;
  const refreshTtlMs = Math.max(
    1000,
    record.session.expiresAt.getTime() - now.getTime()
  );

  const rotatedSession = await prisma.$transaction(async (tx) => {
    const newRefresh = await tx.refreshToken.create({
      data: {
        sessionId: record.sessionId,
        userId: record.userId,
        familyId: record.familyId,
        tokenHash: newTokenHash,
        expiresAt: record.session.expiresAt,
      },
    });

    await tx.refreshToken.update({
      where: { id: record.id },
      data: {
        revokedAt: now,
        replacedById: newRefresh.id,
      },
    });

    return tx.session.update({
      where: { id: record.sessionId },
      data: {
        tokenHash: newTokenHash,
        lastActivityAt: now,
        ...(metadata.ipAddress ? { ipAddress: metadata.ipAddress } : {}),
        ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
      },
    });
  });

  const accessToken = signAccessToken(
    {
      sub: userEntity.id,
      sid: rotatedSession.id,
      fid: rotatedSession.familyId,
    },
    env.ACCESS_TOKEN_TTL_MINUTES * 60
  );

  return {
    user: sanitizeUser(userEntity, {
      permissions: resolved.effectivePermissions,
      rolePermissions: resolved.rolePermissions,
      permissionOverrides: resolved.overrides,
      overrideCount: resolved.overrides.length,
    }),
    accessToken,
    accessTtlMs,
    rawRefreshToken: newRawRefreshToken,
    refreshTtlMs,
    session: {
      id: rotatedSession.id,
      expiresAt: rotatedSession.expiresAt,
      lastActivityAt: rotatedSession.lastActivityAt,
      idleTimeoutMs,
      idleExpiresAt: new Date(
        rotatedSession.lastActivityAt.getTime() + idleTimeoutMs
      ),
      rememberMe: rotatedSession.rememberMe,
    },
  };
}

export async function logoutSession(
  rawAccessToken?: string,
  rawRefreshToken?: string
) {
  const sessionIds = new Set<string>();

  if (rawAccessToken) {
    const verified = verifyAccessToken(rawAccessToken, { ignoreExpiration: true });
    if (verified.status !== "invalid") {
      sessionIds.add(verified.payload.sid);
    }
  }

  if (rawRefreshToken) {
    const hash = sha256(rawRefreshToken);
    const rt = await prisma.refreshToken
      .findUnique({
        where: { tokenHash: hash },
        select: { sessionId: true },
      })
      .catch(() => null);
    if (rt?.sessionId) {
      sessionIds.add(rt.sessionId);
    } else {
      await prisma.session
        .deleteMany({ where: { tokenHash: hash } })
        .catch(() => undefined);
    }
  }

  if (sessionIds.size > 0) {
    await prisma.session
      .deleteMany({ where: { id: { in: Array.from(sessionIds) } } })
      .catch(() => undefined);
  }
}

export async function listMySessions(
  userId: string,
  currentSessionId?: string
) {
  const now = new Date();
  const sessions = await prisma.session.findMany({
    where: {
      userId,
      expiresAt: { gt: now },
    },
    orderBy: [{ lastActivityAt: "desc" }, { createdAt: "desc" }],
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      rememberMe: true,
      createdAt: true,
      lastActivityAt: true,
      expiresAt: true,
    },
  });

  return sessions.map((session) => ({
    id: session.id,
    ipAddress: session.ipAddress,
    userAgent: session.userAgent,
    rememberMe: session.rememberMe,
    createdAt: session.createdAt.toISOString(),
    lastActivityAt: session.lastActivityAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    isCurrent: Boolean(currentSessionId && session.id === currentSessionId),
  }));
}

export async function revokeMySession(
  userId: string,
  targetSessionId: string
) {
  const existing = await prisma.session.findFirst({
    where: { id: targetSessionId, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError(
      404,
      "SESSION_NOT_FOUND",
      "Sesi tidak ditemukan atau sudah berakhir."
    );
  }

  await prisma.session.delete({ where: { id: existing.id } });
  return { id: existing.id };
}

export async function logoutAllOtherSessions(
  userId: string,
  currentSessionId?: string,
  includeCurrent = false
) {
  const result = await prisma.session.deleteMany({
    where: {
      userId,
      ...(!includeCurrent && currentSessionId
        ? { id: { not: currentSessionId } }
        : {}),
    },
  });

  return { revokedCount: result.count };
}

export async function forgotPassword(input: ForgotPasswordInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user || user.accountStatus !== AccountStatus.ACTIVE || !user.isActive) {
    return;
  }

  const rawToken = generateRandomTokenHex(32);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  await prisma.$transaction([
    prisma.verificationToken.updateMany({
      where: {
        userId: user.id,
        type: VerificationTokenType.PASSWORD_RESET,
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    }),
    prisma.verificationToken.create({
      data: {
        userId: user.id,
        type: VerificationTokenType.PASSWORD_RESET,
        tokenHash: sha256(rawToken),
        targetEmail: user.email,
        expiresAt,
      },
    }),
  ]);

  const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${rawToken}`;
  await sendPasswordResetEmail({
    to: user.email,
    fullName: user.fullName,
    resetUrl,
  });
}

export async function resetPassword(input: ResetPasswordInput) {
  const now = new Date();
  const tokenRecord = await prisma.verificationToken.findUnique({
    where: { tokenHash: sha256(input.token) },
  });

  if (
    !tokenRecord ||
    tokenRecord.type !== VerificationTokenType.PASSWORD_RESET ||
    tokenRecord.consumedAt !== null ||
    tokenRecord.expiresAt <= now
  ) {
    throw new AppError(
      400,
      "INVALID_OR_EXPIRED_TOKEN",
      "Tautan reset password tidak valid atau sudah kedaluwarsa."
    );
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: tokenRecord.userId },
      data: {
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.verificationToken.update({
      where: { id: tokenRecord.id },
      data: { consumedAt: now },
    }),
    prisma.session.deleteMany({
      where: { userId: tokenRecord.userId },
    }),
  ]);
}
