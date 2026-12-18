import { Prisma, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import { hasPermission } from "../../config/permissions";
import { AppError } from "../../utils/response";
import { authorSummarySelect, serializeJobPosting } from "../../utils/serializers";
import type {
  CreateJobInput,
  ListJobsQueryInput,
  UpdateJobInput,
} from "./jobs.schema";

export async function listJobs(query: ListJobsQueryInput) {
  const andFilters: Prisma.JobPostingWhereInput[] = [{ isActive: true }];

  if (query.workMode) {
    const mode = query.workMode.trim();
    const lower = mode.toLowerCase();
    if (mode.length > 0 && lower !== "semua" && lower !== "all") {
      andFilters.push({
        workMode: { equals: mode, mode: "insensitive" },
      });
    }
  }

  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { roleTitle: { contains: q, mode: "insensitive" } },
        { company: { contains: q, mode: "insensitive" } },
        { location: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.JobPostingWhereInput = { AND: andFilters };
  const skip = (query.page - 1) * query.limit;

  const [total, jobs] = await Promise.all([
    prisma.jobPosting.count({ where }),
    prisma.jobPosting.findMany({
      where,
      include: {
        referrer: { select: authorSummarySelect },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: jobs.map(serializeJobPosting),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function createJob(userId: string, input: CreateJobInput) {
  const created = await prisma.jobPosting.create({
    data: {
      referrerId: userId,
      roleTitle: input.roleTitle,
      company: input.company,
      workMode: input.workMode,
      location: input.location,
      description: input.description,
      applicationUrl: input.applicationUrl ?? null,
    },
    include: {
      referrer: { select: authorSummarySelect },
    },
  });

  return serializeJobPosting(created);
}

export async function updateJob(
  jobId: string,
  user: User,
  input: UpdateJobInput
) {
  const existing = await prisma.jobPosting.findUnique({
    where: { id: jobId },
  });
  if (!existing) {
    throw new AppError(404, "JOB_NOT_FOUND", "Lowongan kerja tidak ditemukan.");
  }

  if (existing.referrerId !== user.id && !hasPermission(user.role, "content.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah lowongan ini."
    );
  }

  const updated = await prisma.jobPosting.update({
    where: { id: jobId },
    data: {
      ...(input.roleTitle !== undefined ? { roleTitle: input.roleTitle } : {}),
      ...(input.company !== undefined ? { company: input.company } : {}),
      ...(input.workMode !== undefined ? { workMode: input.workMode } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.applicationUrl !== undefined
        ? { applicationUrl: input.applicationUrl }
        : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
    include: {
      referrer: { select: authorSummarySelect },
    },
  });

  return serializeJobPosting(updated);
}

export async function deleteJob(jobId: string, user: User) {
  const existing = await prisma.jobPosting.findUnique({
    where: { id: jobId },
  });
  if (!existing) {
    throw new AppError(404, "JOB_NOT_FOUND", "Lowongan kerja tidak ditemukan.");
  }

  if (existing.referrerId !== user.id && !hasPermission(user.role, "content.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus lowongan ini."
    );
  }

  await prisma.jobPosting.delete({
    where: { id: jobId },
  });
}
