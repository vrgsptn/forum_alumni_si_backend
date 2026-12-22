import { ModerationStatus, Prisma, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import type { AppPermission } from "../../config/permissions";
import { notifyActiveAdmins } from "../../utils/adminNotify";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import {
  authorSummarySelect,
  serializeThread,
  serializeThreadReply,
} from "../../utils/serializers";
import type {
  CreateReplyInput,
  CreateThreadInput,
  ListRepliesQueryInput,
  ListThreadsQueryInput,
  UpdateReplyInput,
  UpdateThreadInput,
} from "./threads.schema";

function buildThreadInclude(currentUserId?: string) {
  return {
    author: { select: authorSummarySelect },
    category: true,
    _count: {
      select: {
        replies: true,
        supports: true,
        bookmarks: true,
      },
    },
    ...(currentUserId
      ? {
          supports: {
            where: { userId: currentUserId },
            select: { userId: true },
          },
          bookmarks: {
            where: { userId: currentUserId },
            select: { userId: true },
          },
        }
      : {}),
  } satisfies Prisma.ThreadInclude;
}

function buildReplyInclude(currentUserId?: string) {
  return {
    author: { select: authorSummarySelect },
    _count: {
      select: {
        likes: true,
        children: true,
      },
    },
    ...(currentUserId
      ? {
          likes: {
            where: { userId: currentUserId },
            select: { userId: true },
          },
        }
      : {}),
  } satisfies Prisma.ThreadReplyInclude;
}

async function assertThreadReadable(
  threadId: string,
  userId: string | undefined,
  actorPermissions?: ReadonlySet<AppPermission>
) {
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    select: {
      id: true,
      authorId: true,
      title: true,
      moderationStatus: true,
    },
  });
  if (
    !thread ||
    (thread.moderationStatus !== ModerationStatus.APPROVED &&
      thread.authorId !== userId &&
      !actorPermissions?.has("content.manage"))
  ) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }
  return thread;
}

export async function listThreads(
  query: ListThreadsQueryInput,
  currentUserId?: string
) {
  if ((query.bookmarked || query.mine) && !currentUserId) {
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

  const andFilters: Prisma.ThreadWhereInput[] =
    query.mine && currentUserId
      ? [{ authorId: currentUserId }]
      : [{ moderationStatus: ModerationStatus.APPROVED }];

  if (query.category) {
    const cat = query.category.trim();
    const lower = cat.toLowerCase();
    if (cat.length > 0 && lower !== "semua" && lower !== "all") {
      andFilters.push({
        category: {
          OR: [
            { id: cat },
            { slug: { equals: cat, mode: "insensitive" } },
            { name: { equals: cat, mode: "insensitive" } },
          ],
        },
      });
    }
  }

  if (query.search && query.search.trim().length > 0) {
    const q = query.search.trim();
    andFilters.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { body: { contains: q, mode: "insensitive" } },
        { author: { fullName: { contains: q, mode: "insensitive" } } },
      ],
    });
  }

  if (query.bookmarked && currentUserId) {
    andFilters.push({
      bookmarks: {
        some: { userId: currentUserId },
      },
    });
  }

  const where: Prisma.ThreadWhereInput =
    andFilters.length > 0 ? { AND: andFilters } : {};

  const orderBy: Prisma.ThreadOrderByWithRelationInput[] =
    query.sort === "popular"
      ? [{ supports: { _count: "desc" } }, { createdAt: "desc" }]
      : [{ isPinned: "desc" }, { createdAt: "desc" }];

  const skip = (query.page - 1) * query.limit;

  const [total, threads] = await Promise.all([
    prisma.thread.count({ where }),
    prisma.thread.findMany({
      where,
      include: buildThreadInclude(currentUserId),
      orderBy,
      skip,
      take: query.limit,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    items: threads.map((t) => serializeThread(t, currentUserId)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
    },
  };
}

export async function getThreadById(
  threadId: string,
  currentUserId?: string,
  actorPermissions?: ReadonlySet<AppPermission>
) {
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    include: {
      ...buildThreadInclude(currentUserId),
      replies: {
        where: { parentId: null },
        include: {
          ...buildReplyInclude(currentUserId),
          children: {
            include: buildReplyInclude(currentUserId),
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: [{ isPinned: "desc" }, { createdAt: "asc" }],
      },
    },
  });

  if (
    !thread ||
    (thread.moderationStatus !== ModerationStatus.APPROVED &&
      thread.authorId !== currentUserId &&
      !actorPermissions?.has("content.manage"))
  ) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

  return serializeThread(thread, currentUserId);
}

export async function createThread(
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: CreateThreadInput
) {
  const category = await prisma.category.findUnique({
    where: { id: input.categoryId },
  });
  if (!category) {
    throw new AppError(404, "CATEGORY_NOT_FOUND", "Kategori diskusi tidak ditemukan.");
  }

  const autoApproved = actorPermissions.has("content.manage");
  const moderationStatus = autoApproved
    ? ModerationStatus.APPROVED
    : ModerationStatus.PENDING;

  const created = await prisma.$transaction(async (tx) => {
    const thread = await tx.thread.create({
      data: {
        authorId: user.id,
        categoryId: input.categoryId,
        title: input.title,
        body: input.body,
        moderationStatus,
      },
      include: buildThreadInclude(user.id),
    });

    if (!autoApproved) {
      await notifyActiveAdmins(
        {
          permission: "content.manage",
          title: "Utas diskusi baru menunggu moderasi",
          detail: `${user.fullName} membuat utas '${thread.title}' yang menunggu persetujuan.`,
          linkUrl: "/admin/requests?tab=threads",
        },
        tx
      );
    }

    return thread;
  });

  return serializeThread(created, user.id);
}

export async function updateThread(
  threadId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateThreadInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.thread.findUnique({
    where: { id: threadId },
  });
  if (!existing) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

  const canManageContent = actorPermissions.has("content.manage");

  if (existing.authorId !== user.id && !canManageContent) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah utas diskusi ini."
    );
  }

  if (input.isPinned !== undefined && !canManageContent) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Hanya administrator yang dapat menyematkan utas diskusi."
    );
  }

  if (input.categoryId !== undefined) {
    const category = await prisma.category.findUnique({
      where: { id: input.categoryId },
    });
    if (!category) {
      throw new AppError(404, "CATEGORY_NOT_FOUND", "Kategori diskusi tidak ditemukan.");
    }
  }

  const hasContentEdit =
    input.title !== undefined ||
    input.body !== undefined ||
    input.categoryId !== undefined;

  const shouldResubmit =
    hasContentEdit &&
    !canManageContent &&
    existing.moderationStatus === ModerationStatus.REJECTED;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.thread.update({
      where: { id: threadId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.isPinned !== undefined && canManageContent
          ? { isPinned: input.isPinned }
          : {}),
        ...(hasContentEdit ? { lastEditedAt: new Date() } : {}),
        ...(shouldResubmit
          ? {
              moderationStatus: ModerationStatus.PENDING,
              moderationNote: null,
              moderatedAt: null,
              moderatedById: null,
            }
          : {}),
      },
      include: buildThreadInclude(user.id),
    });

    if (shouldResubmit) {
      await notifyActiveAdmins(
        {
          permission: "content.manage",
          title: "Utas diskusi diperbarui dan menunggu moderasi ulang",
          detail: `${user.fullName} memperbarui utas '${saved.title}' yang sebelumnya ditolak.`,
          linkUrl: "/admin/requests?tab=threads",
        },
        tx
      );
    }

    if (canManageContent && existing.authorId !== user.id) {
      await recordAuditLog(
        {
          actor: user,
          action: "THREAD_UPDATED",
          targetType: "THREAD",
          targetId: saved.id,
          summary: `Moderator memperbarui utas '${saved.title}'.`,
          ipAddress,
        },
        tx
      );
    }

    return saved;
  });

  return serializeThread(updated, user.id);
}

export async function deleteThread(
  threadId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  const existing = await prisma.thread.findUnique({
    where: { id: threadId },
  });
  if (!existing) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

  const canManageContent = actorPermissions.has("content.manage");
  if (existing.authorId !== user.id && !canManageContent) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus utas diskusi ini."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.thread.delete({
      where: { id: threadId },
    });

    if (canManageContent && existing.authorId !== user.id) {
      await recordAuditLog(
        {
          actor: user,
          action: "THREAD_DELETED",
          targetType: "THREAD",
          targetId: threadId,
          summary: `Moderator menghapus utas '${existing.title}'.`,
          ipAddress,
        },
        tx
      );
    }
  });
}

export async function listThreadReplies(
  threadId: string,
  query: ListRepliesQueryInput,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>
) {
  await assertThreadReadable(threadId, user.id, actorPermissions);

  const orderBy: Prisma.ThreadReplyOrderByWithRelationInput[] =
    query.sort === "popular"
      ? [{ isPinned: "desc" }, { likes: { _count: "desc" } }, { createdAt: "desc" }]
      : [{ isPinned: "desc" }, { createdAt: "desc" }];

  const [totalCount, topLevel] = await Promise.all([
    prisma.threadReply.count({ where: { threadId } }),
    prisma.threadReply.findMany({
      where: { threadId, parentId: null },
      include: {
        ...buildReplyInclude(user.id),
        children: {
          include: buildReplyInclude(user.id),
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy,
    }),
  ]);

  return {
    items: topLevel.map((r) => serializeThreadReply(r, user.id)),
    totalCount,
  };
}

export async function createThreadReply(
  threadId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: CreateReplyInput
) {
  const thread = await assertThreadReadable(threadId, user.id, actorPermissions);

  let effectiveParentId: string | null = null;
  let parentAuthorId: string | null = null;

  if (input.parentId) {
    const parent = await prisma.threadReply.findUnique({
      where: { id: input.parentId },
      select: { id: true, threadId: true, parentId: true, authorId: true },
    });
    if (!parent || parent.threadId !== threadId) {
      throw new AppError(404, "REPLY_NOT_FOUND", "Balasan induk tidak ditemukan.");
    }
    effectiveParentId = parent.parentId ?? parent.id;
    parentAuthorId = parent.authorId;
  }

  const reply = await prisma.$transaction(async (tx) => {
    const createdReply = await tx.threadReply.create({
      data: {
        threadId,
        authorId: user.id,
        parentId: effectiveParentId,
        content: input.content,
      },
      include: buildReplyInclude(user.id),
    });

    const notifiedIds = new Set<string>();

    if (parentAuthorId && parentAuthorId !== user.id) {
      notifiedIds.add(parentAuthorId);
      await tx.notification.create({
        data: {
          userId: parentAuthorId,
          title: "Balasan baru di komentar Anda",
          detail: `${user.fullName} membalas komentar Anda di '${thread.title}'.`,
          linkUrl: `/threads/${thread.id}`,
        },
      });
    }

    if (thread.authorId !== user.id && !notifiedIds.has(thread.authorId)) {
      await tx.notification.create({
        data: {
          userId: thread.authorId,
          title: "Balasan baru di diskusi Anda",
          detail: `${user.fullName} membalas utas '${thread.title}'.`,
          linkUrl: `/threads/${thread.id}`,
        },
      });
    }

    return createdReply;
  });

  return serializeThreadReply(reply, user.id);
}

export async function updateThreadReply(
  threadId: string,
  replyId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateReplyInput
) {
  await assertThreadReadable(threadId, user.id, actorPermissions);

  const reply = await prisma.threadReply.findUnique({
    where: { id: replyId },
  });
  if (!reply || reply.threadId !== threadId) {
    throw new AppError(404, "REPLY_NOT_FOUND", "Balasan diskusi tidak ditemukan.");
  }

  if (input.content !== undefined && reply.authorId !== user.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda hanya dapat mengedit balasan milik Anda sendiri."
    );
  }

  if (input.isPinned !== undefined) {
    if (!actorPermissions.has("content.manage")) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Hanya moderator konten yang dapat menyematkan balasan."
      );
    }
    if (reply.parentId !== null) {
      throw new AppError(
        400,
        "CANNOT_PIN_REPLY",
        "Hanya komentar utama yang dapat disematkan."
      );
    }
  }

  const updated = await prisma.threadReply.update({
    where: { id: replyId },
    data: {
      ...(input.content !== undefined ? { content: input.content } : {}),
      ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
    },
    include: buildReplyInclude(user.id),
  });

  return serializeThreadReply(updated, user.id);
}

export async function toggleThreadReplyLike(
  threadId: string,
  replyId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>
) {
  await assertThreadReadable(threadId, user.id, actorPermissions);

  const reply = await prisma.threadReply.findUnique({
    where: { id: replyId },
    select: { id: true, threadId: true },
  });
  if (!reply || reply.threadId !== threadId) {
    throw new AppError(404, "REPLY_NOT_FOUND", "Balasan diskusi tidak ditemukan.");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.threadReplyLike.findUnique({
      where: {
        replyId_userId: { replyId, userId: user.id },
      },
    });

    let liked = false;
    if (existing) {
      await tx.threadReplyLike.delete({ where: { id: existing.id } });
      liked = false;
    } else {
      await tx.threadReplyLike.create({
        data: { replyId, userId: user.id },
      });
      liked = true;
    }

    const likeCount = await tx.threadReplyLike.count({
      where: { replyId },
    });

    return { replyId, liked, likeCount };
  });
}

export async function deleteThreadReply(
  threadId: string,
  replyId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  const reply = await prisma.threadReply.findUnique({
    where: { id: replyId },
  });
  if (!reply || reply.threadId !== threadId) {
    throw new AppError(404, "REPLY_NOT_FOUND", "Balasan diskusi tidak ditemukan.");
  }

  const canManageContent = actorPermissions.has("content.manage");
  if (reply.authorId !== user.id && !canManageContent) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus balasan ini."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.threadReply.delete({
      where: { id: replyId },
    });

    if (canManageContent && reply.authorId !== user.id) {
      await recordAuditLog(
        {
          actor: user,
          action: "THREAD_REPLY_DELETED",
          targetType: "THREAD",
          targetId: threadId,
          summary: `Moderator menghapus balasan ${replyId} pada utas ${threadId}.`,
          ipAddress,
        },
        tx
      );
    }
  });
}

export async function toggleThreadSupport(
  threadId: string,
  userId: string,
  actorPermissions?: ReadonlySet<AppPermission>
) {
  await assertThreadReadable(threadId, userId, actorPermissions);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.threadSupport.findUnique({
      where: {
        threadId_userId: { threadId, userId },
      },
    });

    let supported = false;
    if (existing) {
      await tx.threadSupport.delete({
        where: { id: existing.id },
      });
      supported = false;
    } else {
      await tx.threadSupport.create({
        data: { threadId, userId },
      });
      supported = true;
    }

    const supportCount = await tx.threadSupport.count({
      where: { threadId },
    });

    return { supported, supportCount };
  });
}

export async function toggleThreadBookmark(
  threadId: string,
  userId: string,
  actorPermissions?: ReadonlySet<AppPermission>
) {
  await assertThreadReadable(threadId, userId, actorPermissions);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.threadBookmark.findUnique({
      where: {
        threadId_userId: { threadId, userId },
      },
    });

    let bookmarked = false;
    if (existing) {
      await tx.threadBookmark.delete({
        where: { id: existing.id },
      });
      bookmarked = false;
    } else {
      await tx.threadBookmark.create({
        data: { threadId, userId },
      });
      bookmarked = true;
    }

    return { bookmarked };
  });
}
