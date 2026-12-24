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
  expiresAt: Date;
  lastActivityAt: Date;
  idleTimeoutMs: number;
  idleExpiresAt: Date;
  rememberMe: boolean;
}

export function serializeSessionInfo(info: SessionInfoPayload) {
  return {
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

  const rawSessionToken = generateRandomTokenHex(32);
  const ttlDays = input.rememberMe ? env.REMEMBER_ME_TTL_DAYS : env.SESSION_TTL_DAYS;
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  const idleTimeoutMs = getIdleTimeoutMs(
    new Set<AppPermission>(resolvedPermissions.effectivePermissions)
  );
  const idleExpiresAt = new Date(now.getTime() + idleTimeoutMs);

  const [updatedUser] = await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: now,
      },
    }),
    prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256(rawSessionToken),
        rememberMe: input.rememberMe,
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        lastActivityAt: now,
        expiresAt,
      },
    }),
  ]);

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
    rawSessionToken,
    expiresAt,
    ttlMs: ttlDays * 24 * 60 * 60 * 1000,
    session: {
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

export async function logoutSession(rawToken: string | undefined) {
  if (!rawToken) return;
  await prisma.session
    .deleteMany({
      where: { tokenHash: sha256(rawToken) },
    })
    .catch(() => undefined);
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
