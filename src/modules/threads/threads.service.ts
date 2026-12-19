import { Prisma, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import type { AppPermission } from "../../config/permissions";
import { AppError } from "../../utils/response";
import {
  authorSummarySelect,
  serializeThread,
  serializeThreadReply,
} from "../../utils/serializers";
import type {
  CreateReplyInput,
  CreateThreadInput,
  ListThreadsQueryInput,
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

export async function listThreads(
  query: ListThreadsQueryInput,
  currentUserId?: string
) {
  if (query.bookmarked && !currentUserId) {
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

  const andFilters: Prisma.ThreadWhereInput[] = [];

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

export async function getThreadById(threadId: string, currentUserId?: string) {
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    include: {
      ...buildThreadInclude(currentUserId),
      replies: {
        include: {
          author: { select: authorSummarySelect },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!thread) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

  return serializeThread(thread, currentUserId);
}

export async function createThread(userId: string, input: CreateThreadInput) {
  const category = await prisma.category.findUnique({
    where: { id: input.categoryId },
  });
  if (!category) {
    throw new AppError(404, "CATEGORY_NOT_FOUND", "Kategori diskusi tidak ditemukan.");
  }

  const created = await prisma.thread.create({
    data: {
      authorId: userId,
      categoryId: input.categoryId,
      title: input.title,
      body: input.body,
    },
    include: buildThreadInclude(userId),
  });

  return serializeThread(created, userId);
}

export async function updateThread(
  threadId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateThreadInput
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

  const updated = await prisma.thread.update({
    where: { id: threadId },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
      ...(input.isPinned !== undefined && canManageContent
        ? { isPinned: input.isPinned }
        : {}),
    },
    include: buildThreadInclude(user.id),
  });

  return serializeThread(updated, user.id);
}

export async function deleteThread(
  threadId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>
) {
  const existing = await prisma.thread.findUnique({
    where: { id: threadId },
  });
  if (!existing) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

  if (existing.authorId !== user.id && !actorPermissions.has("content.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus utas diskusi ini."
    );
  }

  await prisma.thread.delete({
    where: { id: threadId },
  });
}

export async function createThreadReply(
  threadId: string,
  user: User,
  input: CreateReplyInput
) {
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    select: { id: true, authorId: true, title: true },
  });
  if (!thread) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

  const reply = await prisma.$transaction(async (tx) => {
    const createdReply = await tx.threadReply.create({
      data: {
        threadId,
        authorId: user.id,
        content: input.content,
      },
      include: {
        author: { select: authorSummarySelect },
      },
    });

    if (thread.authorId !== user.id) {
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

  return serializeThreadReply(reply);
}

export async function deleteThreadReply(
  threadId: string,
  replyId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>
) {
  const reply = await prisma.threadReply.findUnique({
    where: { id: replyId },
  });
  if (!reply || reply.threadId !== threadId) {
    throw new AppError(404, "REPLY_NOT_FOUND", "Balasan diskusi tidak ditemukan.");
  }

  if (reply.authorId !== user.id && !actorPermissions.has("content.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus balasan ini."
    );
  }

  await prisma.threadReply.delete({
    where: { id: replyId },
  });
}

export async function toggleThreadSupport(threadId: string, userId: string) {
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    select: { id: true },
  });
  if (!thread) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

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

export async function toggleThreadBookmark(threadId: string, userId: string) {
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    select: { id: true },
  });
  if (!thread) {
    throw new AppError(404, "THREAD_NOT_FOUND", "Utas diskusi tidak ditemukan.");
  }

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
