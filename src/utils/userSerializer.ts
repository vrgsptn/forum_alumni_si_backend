import type {
  User,
  UserCertificate,
  UserExperience,
  UserSkill,
  UserSocialLink,
} from "@prisma/client";
import { getRolePermissions } from "../config/permissions";

export interface SanitizeUserOptions {
  permissions?: string[];
  rolePermissions?: string[];
  permissionOverrides?: unknown[];
  overrideCount?: number;
}

export interface DirectoryUserSource extends User {
  socialLinks?: UserSocialLink[];
  _count?: {
    socialLinks: number;
    certificates: number;
    experiences: number;
    skills: number;
  };
}

export function buildUserMediaUrls(
  user: Pick<User, "id" | "updatedAt"> & {
    avatarPath?: string | null;
    bannerPath?: string | null;
  }
) {
  const version = encodeURIComponent(String(user.updatedAt?.getTime?.() ?? Date.now()));
  return {
    avatarUrl: user.avatarPath ? `/api/users/${user.id}/avatar?v=${version}` : null,
    bannerUrl: user.bannerPath ? `/api/users/${user.id}/banner?v=${version}` : null,
  };
}

export function sanitizeUser(user: User, options?: SanitizeUserOptions) {
  const effectivePermissions = options?.permissions ?? getRolePermissions(user.role);
  const mediaUrls = buildUserMediaUrls(user);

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
    headline: user.headline,
    company: user.company,
    bio: user.bio,
    phone: user.phone,
    linkedinUrl: user.linkedinUrl,
    city: user.city,
    avatarUrl: mediaUrls.avatarUrl,
    bannerUrl: mediaUrls.bannerUrl,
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

export function sanitizeSocialLink(link: UserSocialLink) {
  return {
    id: link.id,
    platform: link.platform,
    label: link.label,
    url: link.url,
    displayOrder: link.displayOrder,
    createdAt: link.createdAt.toISOString(),
    updatedAt: link.updatedAt.toISOString(),
  };
}

export function sanitizeCertificate(cert: UserCertificate) {
  return {
    id: cert.id,
    name: cert.name,
    issuer: cert.issuer,
    issueDate: cert.issueDate ? cert.issueDate.toISOString() : null,
    expiryDate: cert.expiryDate ? cert.expiryDate.toISOString() : null,
    credentialId: cert.credentialId,
    credentialUrl: cert.credentialUrl,
    description: cert.description,
    displayOrder: cert.displayOrder,
    createdAt: cert.createdAt.toISOString(),
    updatedAt: cert.updatedAt.toISOString(),
  };
}

export function sanitizeExperience(exp: UserExperience) {
  return {
    id: exp.id,
    title: exp.title,
    company: exp.company,
    employmentType: exp.employmentType,
    location: exp.location,
    startDate: exp.startDate.toISOString(),
    endDate: exp.endDate ? exp.endDate.toISOString() : null,
    isCurrent: exp.isCurrent,
    description: exp.description,
    displayOrder: exp.displayOrder,
    createdAt: exp.createdAt.toISOString(),
    updatedAt: exp.updatedAt.toISOString(),
  };
}

export function sanitizeSkill(skill: UserSkill) {
  return {
    id: skill.id,
    name: skill.name,
    displayOrder: skill.displayOrder,
    createdAt: skill.createdAt.toISOString(),
  };
}

export function sanitizeDirectoryUser(user: DirectoryUserSource) {
  const mediaUrls = buildUserMediaUrls(user);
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
    headline: user.headline,
    company: user.company,
    bio: user.bio,
    linkedinUrl: user.linkedinUrl,
    city: user.city,
    avatarUrl: mediaUrls.avatarUrl,
    bannerUrl: mediaUrls.bannerUrl,
    ...(user.showEmailInDirectory ? { email: user.email } : {}),
    ...(user.showPhoneInDirectory && user.phone ? { phone: user.phone } : {}),
    isVerified: user.isVerified,
    verificationStatus: user.verificationStatus,
    ...(user.socialLinks !== undefined
      ? { socialLinks: user.socialLinks.map(sanitizeSocialLink) }
      : {}),
    ...(user._count !== undefined ? { _count: user._count } : {}),
  };
}

export function sanitizePublicUser(
  user: User,
  options?: {
    isSelf?: boolean;
    includeEmail?: boolean;
    includePhone?: boolean;
    socialLinks?: UserSocialLink[];
    certificates?: UserCertificate[];
    experiences?: UserExperience[];
    skills?: UserSkill[];
  }
) {
  const showEmail = options?.includeEmail ?? user.showEmailInDirectory;
  const showPhone = options?.includePhone ?? user.showPhoneInDirectory;
  const mediaUrls = buildUserMediaUrls(user);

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
    headline: user.headline,
    company: user.company,
    bio: user.bio,
    linkedinUrl: user.linkedinUrl,
    city: user.city,
    avatarUrl: mediaUrls.avatarUrl,
    bannerUrl: mediaUrls.bannerUrl,
    ...(showEmail ? { email: user.email } : {}),
    ...(showPhone && user.phone ? { phone: user.phone } : {}),
    isVerified: user.isVerified,
    verificationStatus: user.verificationStatus,
    isVisibleInDirectory: user.isVisibleInDirectory,
    createdAt: user.createdAt.toISOString(),
    ...(options?.isSelf !== undefined ? { isSelf: options.isSelf } : {}),
    socialLinks: (options?.socialLinks ?? []).map(sanitizeSocialLink),
    certificates: (options?.certificates ?? []).map(sanitizeCertificate),
    experiences: (options?.experiences ?? []).map(sanitizeExperience),
    skills: (options?.skills ?? []).map(sanitizeSkill),
  };
}
