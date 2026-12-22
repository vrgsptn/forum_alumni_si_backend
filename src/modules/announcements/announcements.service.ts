import {
  AnnouncementCategory,
  CommentTargetType,
  Prisma,
  type User,
} from "@prisma/client";
import { prisma } from "../../config/db";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import {
  authorSummarySelect,
  serializeAnnouncement,
} from "../../utils/serializers";
import { getCommentCountsMap } from "../comments/comments.service";
import type {
  CreateAnnouncementInput,
  ListAnnouncementsQueryInput,
  UpdateAnnouncementInput,
} from "./announcements.schema";

function resolveAnnouncementCategory(
  raw: string
): AnnouncementCategory | null {
  const normalized = raw.trim().toLowerCase();
  for (const val of Object.values(AnnouncementCategory)) {
    if (val.toLowerCase() === normalized) {
      return val;
    }
  }
  return null;
}

export async function listAnnouncements(query: ListAnnouncementsQueryInput) {
  const andFilters: Prisma.AnnouncementWhereInput[] = [];

  if (query.category) {
    const rawCat = query.category.trim();
    const lower = rawCat.toLowerCase();
    if (rawCat.length > 0 && lower !== "semua" && lower !== "all") {
      const matched = resolveAnnouncementCategory(rawCat);
      if (!matched) {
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
      andFilters.push({ category: matched });
    }
  }

  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { body: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const where: Prisma.AnnouncementWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};
  const skip = (query.page - 1) * query.limit;

  const [total, items] = await Promise.all([
    prisma.announcement.count({ where }),
    prisma.announcement.findMany({
      where,
      include: {
        author: { select: authorSummarySelect },
      },
      orderBy: [{ isPinned: "desc" }, { publishedAt: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const countsMap = await getCommentCountsMap(
    CommentTargetType.ANNOUNCEMENT,
    items.map((a) => a.id)
  );

  return {
    items: items.map((a) =>
      serializeAnnouncement({
        ...a,
        commentCount: countsMap.get(a.id) ?? 0,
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

export async function getAnnouncementById(announcementId: string) {
  const announcement = await prisma.announcement.findUnique({
    where: { id: announcementId },
    include: {
      author: { select: authorSummarySelect },
    },
  });

  if (!announcement) {
    throw new AppError(
      404,
      "ANNOUNCEMENT_NOT_FOUND",
      "Pengumuman tidak ditemukan."
    );
  }

  const commentCount = await prisma.contentComment.count({
    where: {
      targetType: CommentTargetType.ANNOUNCEMENT,
      targetId: announcement.id,
    },
  });

  return serializeAnnouncement({ ...announcement, commentCount });
}

export async function createAnnouncement(
  actor: User,
  input: CreateAnnouncementInput,
  ipAddress: string | null = null
) {
  const created = await prisma.announcement.create({
    data: {
      authorId: actor.id,
      title: input.title,
      category: input.category,
      body: input.body,
      isPinned: input.isPinned,
      ...(input.publishedAt ? { publishedAt: input.publishedAt } : {}),
    },
    include: {
      author: { select: authorSummarySelect },
    },
  });

  await recordAuditLog({
    actor,
    action: "ANNOUNCEMENT_CREATED",
    targetType: "ANNOUNCEMENT",
    targetId: created.id,
    summary: `Admin menerbitkan pengumuman '${created.title}' (${created.category}).`,
    ipAddress,
  });

  return serializeAnnouncement(created);
}

export async function updateAnnouncement(
  announcementId: string,
  actor: User,
  input: UpdateAnnouncementInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.announcement.findUnique({
    where: { id: announcementId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "ANNOUNCEMENT_NOT_FOUND",
      "Pengumuman tidak ditemukan."
    );
  }

  const updated = await prisma.announcement.update({
    where: { id: announcementId },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
      ...(input.publishedAt !== undefined
        ? { publishedAt: input.publishedAt }
        : {}),
    },
    include: {
      author: { select: authorSummarySelect },
    },
  });

  await recordAuditLog({
    actor,
    action: "ANNOUNCEMENT_UPDATED",
    targetType: "ANNOUNCEMENT",
    targetId: updated.id,
    summary: `Admin memperbarui pengumuman '${updated.title}'.`,
    ipAddress,
  });

  return serializeAnnouncement(updated);
}

export async function deleteAnnouncement(
  announcementId: string,
  actor: User,
  ipAddress: string | null = null
) {
  const existing = await prisma.announcement.findUnique({
    where: { id: announcementId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "ANNOUNCEMENT_NOT_FOUND",
      "Pengumuman tidak ditemukan."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.contentComment.deleteMany({
      where: {
        targetType: CommentTargetType.ANNOUNCEMENT,
        targetId: announcementId,
      },
    });

    await tx.announcement.delete({
      where: { id: announcementId },
    });

    await recordAuditLog(
      {
        actor,
        action: "ANNOUNCEMENT_DELETED",
        targetType: "ANNOUNCEMENT",
        targetId: announcementId,
        summary: `Admin menghapus pengumuman '${existing.title}'.`,
        ipAddress,
      },
      tx
    );
  });
}
