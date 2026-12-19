import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { AppError } from "../../utils/response";
import {
  sanitizeCertificate,
  sanitizeExperience,
  sanitizeSkill,
} from "../../utils/userSerializer";
import type {
  CertificateCreateInput,
  CertificateUpdateInput,
  ExperienceCreateInput,
  ExperienceUpdateInput,
  SkillCreateInput,
} from "./profilePortfolio.schema";

export const MAX_CERTIFICATES_PER_USER = 30;
export const MAX_EXPERIENCES_PER_USER = 30;
export const MAX_SKILLS_PER_USER = 40;

// ---------------------------------------------------------------------------
// Certificates
// ---------------------------------------------------------------------------

export async function listMyCertificates(userId: string) {
  const rows = await prisma.userCertificate.findMany({
    where: { userId },
    orderBy: [{ displayOrder: "asc" }, { issueDate: "desc" }, { createdAt: "desc" }],
  });
  return rows.map(sanitizeCertificate);
}

export async function createMyCertificate(
  userId: string,
  input: CertificateCreateInput
) {
  const count = await prisma.userCertificate.count({ where: { userId } });
  if (count >= MAX_CERTIFICATES_PER_USER) {
    throw new AppError(
      400,
      "CERTIFICATE_LIMIT",
      `Maksimal ${MAX_CERTIFICATES_PER_USER} sertifikat per akun.`
    );
  }

  const created = await prisma.userCertificate.create({
    data: {
      userId,
      name: input.name,
      issuer: input.issuer,
      issueDate: input.issueDate ?? null,
      expiryDate: input.expiryDate ?? null,
      credentialId: input.credentialId ?? null,
      credentialUrl: input.credentialUrl ?? null,
      description: input.description ?? null,
      displayOrder: input.displayOrder ?? 0,
    },
  });
  return sanitizeCertificate(created);
}

export async function updateMyCertificate(
  userId: string,
  certificateId: string,
  input: CertificateUpdateInput
) {
  const existing = await prisma.userCertificate.findFirst({
    where: { id: certificateId, userId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "CERTIFICATE_NOT_FOUND",
      "Sertifikat tidak ditemukan atau bukan milik Anda."
    );
  }

  const nextIssueDate =
    input.issueDate !== undefined ? input.issueDate : existing.issueDate;
  const nextExpiryDate =
    input.expiryDate !== undefined ? input.expiryDate : existing.expiryDate;

  if (
    nextIssueDate &&
    nextExpiryDate &&
    nextExpiryDate.getTime() < nextIssueDate.getTime()
  ) {
    throw new AppError(
      400,
      "INVALID_DATE_RANGE",
      "Tanggal kedaluwarsa tidak boleh lebih awal dari tanggal terbit."
    );
  }

  const data: Prisma.UserCertificateUpdateInput = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.issuer !== undefined) data.issuer = input.issuer;
  if (input.issueDate !== undefined) data.issueDate = input.issueDate;
  if (input.expiryDate !== undefined) data.expiryDate = input.expiryDate;
  if (input.credentialId !== undefined) data.credentialId = input.credentialId;
  if (input.credentialUrl !== undefined) data.credentialUrl = input.credentialUrl;
  if (input.description !== undefined) data.description = input.description;
  if (input.displayOrder !== undefined) data.displayOrder = input.displayOrder;

  const updated = await prisma.userCertificate.update({
    where: { id: certificateId },
    data,
  });
  return sanitizeCertificate(updated);
}

export async function deleteMyCertificate(
  userId: string,
  certificateId: string
) {
  const existing = await prisma.userCertificate.findFirst({
    where: { id: certificateId, userId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "CERTIFICATE_NOT_FOUND",
      "Sertifikat tidak ditemukan atau bukan milik Anda."
    );
  }

  await prisma.userCertificate.delete({ where: { id: certificateId } });
  return { id: certificateId };
}

// ---------------------------------------------------------------------------
// Experiences
// ---------------------------------------------------------------------------

export async function listMyExperiences(userId: string) {
  const rows = await prisma.userExperience.findMany({
    where: { userId },
    orderBy: [
      { isCurrent: "desc" },
      { startDate: "desc" },
      { displayOrder: "asc" },
      { createdAt: "desc" },
    ],
  });
  return rows.map(sanitizeExperience);
}

export async function createMyExperience(
  userId: string,
  input: ExperienceCreateInput
) {
  const count = await prisma.userExperience.count({ where: { userId } });
  if (count >= MAX_EXPERIENCES_PER_USER) {
    throw new AppError(
      400,
      "EXPERIENCE_LIMIT",
      `Maksimal ${MAX_EXPERIENCES_PER_USER} pengalaman kerja per akun.`
    );
  }

  const endDate = input.isCurrent ? null : (input.endDate ?? null);
  if (endDate && endDate.getTime() < input.startDate.getTime()) {
    throw new AppError(
      400,
      "INVALID_DATE_RANGE",
      "Tanggal selesai tidak boleh lebih awal dari tanggal mulai."
    );
  }

  const created = await prisma.userExperience.create({
    data: {
      userId,
      title: input.title,
      company: input.company,
      employmentType: input.employmentType ?? null,
      location: input.location ?? null,
      startDate: input.startDate,
      endDate,
      isCurrent: input.isCurrent,
      description: input.description ?? null,
      displayOrder: input.displayOrder ?? 0,
    },
  });
  return sanitizeExperience(created);
}

export async function updateMyExperience(
  userId: string,
  experienceId: string,
  input: ExperienceUpdateInput
) {
  const existing = await prisma.userExperience.findFirst({
    where: { id: experienceId, userId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "EXPERIENCE_NOT_FOUND",
      "Pengalaman kerja tidak ditemukan atau bukan milik Anda."
    );
  }

  const nextIsCurrent =
    input.isCurrent !== undefined ? input.isCurrent : existing.isCurrent;
  const nextStartDate =
    input.startDate !== undefined ? input.startDate : existing.startDate;
  const nextEndDate = nextIsCurrent
    ? null
    : input.endDate !== undefined
      ? input.endDate
      : existing.endDate;

  if (nextEndDate && nextEndDate.getTime() < nextStartDate.getTime()) {
    throw new AppError(
      400,
      "INVALID_DATE_RANGE",
      "Tanggal selesai tidak boleh lebih awal dari tanggal mulai."
    );
  }

  const data: Prisma.UserExperienceUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.company !== undefined) data.company = input.company;
  if (input.employmentType !== undefined) data.employmentType = input.employmentType;
  if (input.location !== undefined) data.location = input.location;
  if (input.startDate !== undefined) data.startDate = input.startDate;
  if (input.isCurrent !== undefined) data.isCurrent = input.isCurrent;
  if (nextIsCurrent) {
    data.endDate = null;
  } else if (input.endDate !== undefined) {
    data.endDate = input.endDate;
  }
  if (input.description !== undefined) data.description = input.description;
  if (input.displayOrder !== undefined) data.displayOrder = input.displayOrder;

  const updated = await prisma.userExperience.update({
    where: { id: experienceId },
    data,
  });
  return sanitizeExperience(updated);
}

export async function deleteMyExperience(userId: string, experienceId: string) {
  const existing = await prisma.userExperience.findFirst({
    where: { id: experienceId, userId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "EXPERIENCE_NOT_FOUND",
      "Pengalaman kerja tidak ditemukan atau bukan milik Anda."
    );
  }

  await prisma.userExperience.delete({ where: { id: experienceId } });
  return { id: experienceId };
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export async function listMySkills(userId: string) {
  const rows = await prisma.userSkill.findMany({
    where: { userId },
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.map(sanitizeSkill);
}

export async function addMySkills(userId: string, input: SkillCreateInput) {
  const rawNames = "names" in input ? input.names : [input.name];

  // Deduplicate case-insensitively inside the incoming payload.
  const seenPayload = new Set<string>();
  const uniquePayload: string[] = [];
  for (const raw of rawNames) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seenPayload.has(key)) continue;
    seenPayload.add(key);
    uniquePayload.push(trimmed);
  }

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.userSkill.findMany({
      where: { userId },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    });

    const existingLower = new Set(existing.map((s) => s.name.trim().toLowerCase()));
    const toAdd: string[] = [];
    const skipped: string[] = [];

    for (const candidate of uniquePayload) {
      if (existingLower.has(candidate.toLowerCase())) {
        skipped.push(candidate);
      } else {
        toAdd.push(candidate);
      }
    }

    if (existing.length + toAdd.length > MAX_SKILLS_PER_USER) {
      throw new AppError(
        400,
        "SKILL_LIMIT",
        `Maksimal ${MAX_SKILLS_PER_USER} keahlian per akun.`
      );
    }

    let nextOrder =
      existing.length > 0
        ? Math.max(...existing.map((s) => s.displayOrder)) + 1
        : 0;

    const added = [];
    for (const name of toAdd) {
      const created = await tx.userSkill.create({
        data: {
          userId,
          name,
          displayOrder: nextOrder++,
        },
      });
      added.push(created);
    }

    const allRows = await tx.userSkill.findMany({
      where: { userId },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    });

    return {
      added: added.map(sanitizeSkill),
      skipped,
      items: allRows.map(sanitizeSkill),
    };
  });

  return result;
}

export async function deleteMySkill(userId: string, skillId: string) {
  const existing = await prisma.userSkill.findFirst({
    where: { id: skillId, userId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "SKILL_NOT_FOUND",
      "Keahlian tidak ditemukan atau bukan milik Anda."
    );
  }

  await prisma.userSkill.delete({ where: { id: skillId } });
  return { id: skillId };
}
