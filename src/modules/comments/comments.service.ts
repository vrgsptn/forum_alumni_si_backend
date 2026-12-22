import { CommentTargetType, ModerationStatus, Prisma, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import type { AppPermission } from "../../config/permissions";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import {
  authorSummarySelect,
  serializeContentComment,
} from "../../utils/serializers";
import type {
  CreateCommentInput,
  ListCommentsQueryInput,
  UpdateCommentInput,
} from "./comments.schema";

export async function getCommentCountsMap(
  targetType: CommentTargetType,
  targetIds: string[]
): Promise<Map<string, number>> {
  const countsMap = new Map<string, number>();
  if (targetIds.length === 0) return countsMap;

  const grouped = await prisma.contentComment.groupBy({
    by: ["targetId"],
    where: {
      targetType,
      targetId: { in: targetIds },
    },
    _count: { _all: true },
  });

  for (const row of grouped) {
    countsMap.set(row.targetId, row._count._all);
  }
  return countsMap;
}

async function verifyCommentTargetAccess(
  targetType: CommentTargetType,
  targetId: string,
  userId: string,
  actorPermissions: ReadonlySet<AppPermission>
): Promise<{ ownerId: string; label: string; linkUrl: string }> {
  const canModerate = actorPermissions.has("content.manage");

  if (targetType === CommentTargetType.JOB) {
    const job = await prisma.jobPosting.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        referrerId: true,
        roleTitle: true,
        company: true,
        isActive: true,
        moderationStatus: true,
      },
    });
    if (
      !job ||
      ((!job.isActive || job.moderationStatus !== ModerationStatus.APPROVED) &&
        job.referrerId !== userId &&
        !canModerate)
    ) {
      throw new AppError(404, "JOB_NOT_FOUND", "Lowongan kerja tidak ditemukan.");
    }
    return {
      ownerId: job.referrerId,
      label: `${job.roleTitle} di ${job.company}`,
      linkUrl: `/lowongan/${job.id}`,
    };
  }

  if (targetType === CommentTargetType.EVENT) {
    const ev = await prisma.event.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        creatorId: true,
        title: true,
        moderationStatus: true,
      },
    });
    if (
      !ev ||
      (ev.moderationStatus !== ModerationStatus.APPROVED &&
        ev.creatorId !== userId &&
        !canModerate)
    ) {
      throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
    }
    return {
      ownerId: ev.creatorId,
      label: ev.title,
      linkUrl: `/kegiatan/${ev.id}`,
    };
  }

  const announcement = await prisma.announcement.findUnique({
    where: { id: targetId },
    select: {
      id: true,
      authorId: true,
      title: true,
    },
  });
  if (!announcement) {
    throw new AppError(
      404,
      "ANNOUNCEMENT_NOT_FOUND",
      "Pengumuman tidak ditemukan."
    );
  }
  return {
    ownerId: announcement.authorId,
    label: announcement.title,
    linkUrl: `/pengumuman/${announcement.id}`,
  };
}

function buildCommentInclude(currentUserId: string) {
  return {
    author: { select: authorSummarySelect },
    _count: {
      select: {
        likes: true,
        children: true,
      },
    },
    likes: {
      where: { userId: currentUserId },
      select: { userId: true },
    },
  } satisfies Prisma.ContentCommentInclude;
}

export async function listComments(
  query: ListCommentsQueryInput,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>
) {
  await verifyCommentTargetAccess(
    query.targetType,
    query.targetId,
    user.id,
    actorPermissions
  );

  const orderBy: Prisma.ContentCommentOrderByWithRelationInput[] =
    query.sort === "popular"
      ? [{ isPinned: "desc" }, { likes: { _count: "desc" } }, { createdAt: "desc" }]
      : [{ isPinned: "desc" }, { createdAt: "desc" }];

  const [totalCount, topLevel] = await Promise.all([
    prisma.contentComment.count({
      where: {
        targetType: query.targetType,
        targetId: query.targetId,
      },
    }),
    prisma.contentComment.findMany({
      where: {
        targetType: query.targetType,
        targetId: query.targetId,
        parentId: null,
      },
      include: {
        ...buildCommentInclude(user.id),
        children: {
          include: buildCommentInclude(user.id),
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy,
    }),
  ]);

  return {
    items: topLevel.map((comment) => serializeContentComment(comment, user.id)),
    totalCount,
  };
}

export async function createComment(
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: CreateCommentInput
) {
  const target = await verifyCommentTargetAccess(
    input.targetType,
    input.targetId,
    user.id,
    actorPermissions
  );

  let effectiveParentId: string | null = null;
  let parentAuthorId: string | null = null;

  if (input.parentId) {
    const parent = await prisma.contentComment.findUnique({
      where: { id: input.parentId },
      select: {
        id: true,
        targetType: true,
        targetId: true,
        parentId: true,
        authorId: true,
      },
    });
    if (
      !parent ||
      parent.targetType !== input.targetType ||
      parent.targetId !== input.targetId
    ) {
      throw new AppError(
        404,
        "COMMENT_NOT_FOUND",
        "Komentar induk tidak ditemukan."
      );
    }
    effectiveParentId = parent.parentId ?? parent.id;
    parentAuthorId = parent.authorId;
  }

  const created = await prisma.$transaction(async (tx) => {
    const saved = await tx.contentComment.create({
      data: {
        targetType: input.targetType,
        targetId: input.targetId,
        authorId: user.id,
        parentId: effectiveParentId,
        content: input.content,
      },
      include: buildCommentInclude(user.id),
    });

    const notifiedIds = new Set<string>();

    if (parentAuthorId && parentAuthorId !== user.id) {
      notifiedIds.add(parentAuthorId);
      await tx.notification.create({
        data: {
          userId: parentAuthorId,
          title: "Balasan baru di komentar Anda",
          detail: `${user.fullName} membalas komentar Anda pada '${target.label}'.`,
          linkUrl: target.linkUrl,
        },
      });
    }

    if (target.ownerId !== user.id && !notifiedIds.has(target.ownerId)) {
      await tx.notification.create({
        data: {
          userId: target.ownerId,
          title: "Komentar baru pada kiriman Anda",
          detail: `${user.fullName} berkomentar pada '${target.label}'.`,
          linkUrl: target.linkUrl,
        },
      });
    }

    return saved;
  });

  return serializeContentComment(created, user.id);
}

export async function updateComment(
  commentId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateCommentInput
) {
  const existing = await prisma.contentComment.findUnique({
    where: { id: commentId },
  });
  if (!existing) {
    throw new AppError(404, "COMMENT_NOT_FOUND", "Komentar tidak ditemukan.");
  }

  await verifyCommentTargetAccess(
    existing.targetType,
    existing.targetId,
    user.id,
    actorPermissions
  );

  if (input.content !== undefined && existing.authorId !== user.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda hanya dapat mengedit komentar milik Anda sendiri."
    );
  }

  if (input.isPinned !== undefined) {
    if (!actorPermissions.has("content.manage")) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Hanya moderator konten yang dapat menyematkan komentar."
      );
    }
    if (existing.parentId !== null) {
      throw new AppError(
        400,
        "CANNOT_PIN_REPLY",
        "Hanya komentar utama yang dapat disematkan."
      );
    }
  }

  const updated = await prisma.contentComment.update({
    where: { id: commentId },
    data: {
      ...(input.content !== undefined ? { content: input.content } : {}),
      ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
    },
    include: buildCommentInclude(user.id),
  });

  return serializeContentComment(updated, user.id);
}

export async function deleteComment(
  commentId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  const existing = await prisma.contentComment.findUnique({
    where: { id: commentId },
  });
  if (!existing) {
    throw new AppError(404, "COMMENT_NOT_FOUND", "Komentar tidak ditemukan.");
  }

  await verifyCommentTargetAccess(
    existing.targetType,
    existing.targetId,
    user.id,
    actorPermissions
  );

  const canManage = actorPermissions.has("content.manage");
  if (existing.authorId !== user.id && !canManage) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus komentar ini."
    );
  }

  await prisma.contentComment.delete({
    where: { id: commentId },
  });

  if (canManage && existing.authorId !== user.id) {
    await recordAuditLog({
      actor: user,
      action: "COMMENT_DELETED",
      targetType: existing.targetType,
      targetId: existing.targetId,
      summary: `Moderator menghapus komentar ${commentId} pada ${existing.targetType} (${existing.targetId}).`,
      ipAddress,
    });
  }
}

export async function toggleCommentLike(
  commentId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>
) {
  const comment = await prisma.contentComment.findUnique({
    where: { id: commentId },
    select: { id: true, targetType: true, targetId: true },
  });
  if (!comment) {
    throw new AppError(404, "COMMENT_NOT_FOUND", "Komentar tidak ditemukan.");
  }

  await verifyCommentTargetAccess(
    comment.targetType,
    comment.targetId,
    user.id,
    actorPermissions
  );

  return prisma.$transaction(async (tx) => {
    const existing = await tx.contentCommentLike.findUnique({
      where: {
        commentId_userId: { commentId, userId: user.id },
      },
    });

    let liked = false;
    if (existing) {
      await tx.contentCommentLike.delete({ where: { id: existing.id } });
      liked = false;
    } else {
      await tx.contentCommentLike.create({
        data: { commentId, userId: user.id },
      });
      liked = true;
    }

    const likeCount = await tx.contentCommentLike.count({
      where: { commentId },
    });

    return { commentId, liked, likeCount };
  });
}
