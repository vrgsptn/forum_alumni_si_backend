import type { User } from "@prisma/client";

export function sanitizeUser(user: User) {
  return {
    id: user.id,
    nim: user.nim,
    email: user.email,
    fullName: user.fullName,
    cohortYear: user.cohortYear,
    university: user.university,
    faculty: user.faculty,
    studyProgram: user.studyProgram,
    concentration: user.concentration,
    academicStatus: user.academicStatus,
    role: user.role,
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
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function sanitizeDirectoryUser(user: User) {
  return {
    id: user.id,
    nim: user.nim,
    fullName: user.fullName,
    cohortYear: user.cohortYear,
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
    isVerified: user.isVerified,
    verificationStatus: user.verificationStatus,
  };
}
