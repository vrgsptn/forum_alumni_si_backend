import type { User } from "@prisma/client";
import { getRolePermissions } from "../config/permissions";

export interface SanitizeUserOptions {
  permissions?: string[];
  rolePermissions?: string[];
  permissionOverrides?: unknown[];
  overrideCount?: number;
}

export function sanitizeUser(user: User, options?: SanitizeUserOptions) {
  const effectivePermissions = options?.permissions ?? getRolePermissions(user.role);

  return {
    id: user.id,
    nim: user.nim,
    email: user.email,
    fullName: user.fullName,
    cohortYear: user.cohortYear,
    graduationYear: user.graduationYear,
    university: user.university,
    faculty: user.faculty,
    studyProgram: user.studyProgram,
    concentration: user.concentration,
    academicStatus: user.academicStatus,
    role: user.role,
    permissions: effectivePermissions,
    ...(options?.rolePermissions !== undefined
      ? { rolePermissions: options.rolePermissions }
      : {}),
    ...(options?.permissionOverrides !== undefined
      ? { permissionOverrides: options.permissionOverrides }
      : {}),
    ...(options?.overrideCount !== undefined
      ? { overrideCount: options.overrideCount }
      : {}),
    roleTitle: user.roleTitle,
    company: user.company,
    bio: user.bio,
    phone: user.phone,
    linkedinUrl: user.linkedinUrl,
    city: user.city,
    emailVerifiedAt: user.emailVerifiedAt,
    isVerified: user.isVerified,
    verificationStatus: user.verificationStatus,
    verificationDocPath: user.verificationDocPath,
    verificationNote: user.verificationNote,
    accountStatus: user.accountStatus,
    suspendReason: user.suspendReason,
    suspendedAt: user.suspendedAt,
    isActive: user.isActive,
    isVisibleInDirectory: user.isVisibleInDirectory,
    showEmailInDirectory: user.showEmailInDirectory,
    showPhoneInDirectory: user.showPhoneInDirectory,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function sanitizeAdminUser(user: User, options?: SanitizeUserOptions) {
  return {
    ...sanitizeUser(user, options),
    internalAdminNote: user.internalAdminNote,
    failedLoginAttempts: user.failedLoginAttempts,
    lockedUntil: user.lockedUntil,
  };
}

export function sanitizeDirectoryUser(user: User) {
  return {
    id: user.id,
    nim: user.nim,
    fullName: user.fullName,
    cohortYear: user.cohortYear,
    graduationYear: user.graduationYear,
    university: user.university,
    faculty: user.faculty,
    studyProgram: user.studyProgram,
    concentration: user.concentration,
    academicStatus: user.academicStatus,
    role: user.role,
    roleTitle: user.roleTitle,
    company: user.company,
    bio: user.bio,
    linkedinUrl: user.linkedinUrl,
    city: user.city,
    ...(user.showEmailInDirectory ? { email: user.email } : {}),
    ...(user.showPhoneInDirectory && user.phone ? { phone: user.phone } : {}),
    isVerified: user.isVerified,
    verificationStatus: user.verificationStatus,
  };
}
