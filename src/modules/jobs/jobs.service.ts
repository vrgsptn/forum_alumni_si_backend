import {
  CommentTargetType,
  ModerationStatus,
  Prisma,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import type { AppPermission } from "../../config/permissions";
import { notifyActiveAdmins } from "../../utils/adminNotify";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import { authorSummarySelect, serializeJobPosting } from "../../utils/serializers";
import { getCommentCountsMap } from "../comments/comments.service";
import type {
  CreateJobInput,
  ListJobsQueryInput,
  UpdateJobInput,
} from "./jobs.schema";

export async function listJobs(
  query: ListJobsQueryInput,
  currentUserId?: string
) {
  if (query.mine && !currentUserId) {
    return {
      items: [],
      meta: {
        page: query.page,
        limit: query.limit,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const andFilters: Prisma.JobPostingWhereInput[] =
    query.mine && currentUserId
      ? [{ referrerId: currentUserId }]
      : [{ isActive: true, moderationStatus: ModerationStatus.APPROVED }];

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
  const countsMap = await getCommentCountsMap(
    CommentTargetType.JOB,
    jobs.map((j) => j.id)
  );

  return {
    items: jobs.map((j) =>
      serializeJobPosting({
        ...j,
        commentCount: countsMap.get(j.id) ?? 0,
      })
    ),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function getJobById(
  jobId: string,
  userId: string,
  actorPermissions: ReadonlySet<AppPermission>
) {
  const job = await prisma.jobPosting.findUnique({
    where: { id: jobId },
    include: {
      referrer: { select: authorSummarySelect },
    },
  });

  if (
    !job ||
    ((!job.isActive || job.moderationStatus !== ModerationStatus.APPROVED) &&
      job.referrerId !== userId &&
      !actorPermissions.has("content.manage"))
  ) {
    throw new AppError(404, "JOB_NOT_FOUND", "Lowongan kerja tidak ditemukan.");
  }

  const commentCount = await prisma.contentComment.count({
    where: {
      targetType: CommentTargetType.JOB,
      targetId: job.id,
    },
  });

  return serializeJobPosting({ ...job, commentCount });
}

export async function createJob(
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: CreateJobInput,
  ipAddress: string | null = null
) {
  const autoApproved = actorPermissions.has("content.manage");
  const moderationStatus = autoApproved
    ? ModerationStatus.APPROVED
    : ModerationStatus.PENDING;

  const created = await prisma.$transaction(async (tx) => {
    const job = await tx.jobPosting.create({
      data: {
        referrerId: user.id,
        roleTitle: input.roleTitle,
        company: input.company,
        workMode: input.workMode,
        location: input.location,
        description: input.description,
        applicationUrl: input.applicationUrl ?? null,
        moderationStatus,
        isActive: true,
      },
      include: {
        referrer: { select: authorSummarySelect },
      },
    });

    if (!autoApproved) {
      await notifyActiveAdmins(
        {
          permission: "content.manage",
          title: "Lowongan baru menunggu moderasi",
          detail: `${user.fullName} mengirim lowongan '${job.roleTitle}' di ${job.company}.`,
          linkUrl: "/admin/requests?tab=jobs",
        },
        tx
      );
    }

    if (actorPermissions.has("admin.access")) {
      await recordAuditLog(
        {
          actor: user,
          action: "JOB_CREATED",
          targetType: "JOB",
          targetId: job.id,
          summary: `Admin membuat lowongan '${job.roleTitle}' di ${job.company}.`,
          ipAddress,
        },
        tx
      );
    }

    return job;
  });

  return serializeJobPosting({ ...created, commentCount: 0 });
}

export async function updateJob(
  jobId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateJobInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.jobPosting.findUnique({
    where: { id: jobId },
  });
  if (!existing) {
    throw new AppError(404, "JOB_NOT_FOUND", "Lowongan kerja tidak ditemukan.");
  }

  const canManageContent = actorPermissions.has("content.manage");
  if (existing.referrerId !== user.id && !canManageContent) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah lowongan ini."
    );
  }

  const hasContentEdit =
    input.roleTitle !== undefined ||
    input.company !== undefined ||
    input.workMode !== undefined ||
    input.location !== undefined ||
    input.description !== undefined ||
    input.applicationUrl !== undefined;

  const shouldResubmit =
    hasContentEdit &&
    !canManageContent &&
    existing.moderationStatus === ModerationStatus.REJECTED;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.jobPosting.update({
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
        ...(hasContentEdit ? { lastEditedAt: new Date() } : {}),
        ...(shouldResubmit
          ? {
              moderationStatus: ModerationStatus.PENDING,
              moderationNote: null,
              moderatedAt: null,
              moderatedById: null,
              isActive: true,
            }
          : {}),
      },
      include: {
        referrer: { select: authorSummarySelect },
      },
    });

    if (shouldResubmit) {
      await notifyActiveAdmins(
        {
          permission: "content.manage",
          title: "Lowongan diperbarui dan menunggu moderasi ulang",
          detail: `${user.fullName} memperbarui lowongan '${saved.roleTitle}' di ${saved.company} yang sebelumnya ditolak.`,
          linkUrl: "/admin/requests?tab=jobs",
        },
        tx
      );
    }

    if (actorPermissions.has("admin.access")) {
      await recordAuditLog(
        {
          actor: user,
          action: "JOB_UPDATED",
          targetType: "JOB",
          targetId: saved.id,
          summary: `Admin memperbarui lowongan '${saved.roleTitle}' (${saved.company}).`,
          ipAddress,
        },
        tx
      );
    }

    return saved;
  });

  return serializeJobPosting(updated);
}

export async function deleteJob(
  jobId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  const existing = await prisma.jobPosting.findUnique({
    where: { id: jobId },
  });
  if (!existing) {
    throw new AppError(404, "JOB_NOT_FOUND", "Lowongan kerja tidak ditemukan.");
  }

  if (
    existing.referrerId !== user.id &&
    !actorPermissions.has("content.manage")
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus lowongan ini."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.contentComment.deleteMany({
      where: {
        targetType: CommentTargetType.JOB,
        targetId: jobId,
      },
    });

    await tx.jobPosting.delete({
      where: { id: jobId },
    });

    if (actorPermissions.has("admin.access")) {
      await recordAuditLog(
        {
          actor: user,
          action: "JOB_DELETED",
          targetType: "JOB",
          targetId: jobId,
          summary: `Admin menghapus lowongan '${existing.roleTitle}' (${existing.company}).`,
          ipAddress,
        },
        tx
      );
    }
  });
}
