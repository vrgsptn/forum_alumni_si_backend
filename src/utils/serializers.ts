import type {
  Announcement,
  Category,
  Event,
  JobPosting,
  Notification,
  Thread,
  ThreadReply,
  User,
} from "@prisma/client";

export type SafeAuthorSource = Pick<
  User,
  | "id"
  | "nim"
  | "fullName"
  | "cohortYear"
  | "academicStatus"
  | "studyProgram"
  | "concentration"
  | "roleTitle"
  | "company"
  | "isVerified"
  | "verificationStatus"
>;

export const authorSummarySelect = {
  id: true,
  nim: true,
  fullName: true,
  cohortYear: true,
  academicStatus: true,
  studyProgram: true,
  concentration: true,
  roleTitle: true,
  company: true,
  isVerified: true,
  verificationStatus: true,
} as const;

export function getParamId(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0] ?? "";
  return param ?? "";
}

export function computeInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function sanitizeAuthorSummary(user: SafeAuthorSource) {
  return {
    id: user.id,
    nim: user.nim,
    fullName: user.fullName,
    initials: computeInitials(user.fullName),
    cohortYear: user.cohortYear,
    academicStatus: user.academicStatus,
    studyProgram: user.studyProgram,
    concentration: user.concentration,
    roleTitle: user.roleTitle,
    company: user.company,
    isVerified: user.isVerified,
    verificationStatus: user.verificationStatus,
  };
}

export function serializeCategory(category: Category) {
  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    pastelBg: category.pastelBg,
    pastelText: category.pastelText,
    sortOrder: category.sortOrder,
  };
}

export function serializeThreadReply(
  reply: ThreadReply & { author: SafeAuthorSource }
) {
  return {
    id: reply.id,
    threadId: reply.threadId,
    authorId: reply.authorId,
    content: reply.content,
    createdAt: reply.createdAt.toISOString(),
    updatedAt: reply.updatedAt.toISOString(),
    author: sanitizeAuthorSummary(reply.author),
  };
}

export interface ThreadSerializationInput extends Thread {
  author: SafeAuthorSource;
  category: Category;
  _count: {
    replies: number;
    supports: number;
    bookmarks?: number;
  };
  supports?: { userId: string }[];
  bookmarks?: { userId: string }[];
  replies?: Array<ThreadReply & { author: SafeAuthorSource }>;
}

export function serializeThread(
  thread: ThreadSerializationInput,
  currentUserId?: string
) {
  const replyCount = thread._count.replies;
  const supportCount = thread._count.supports;
  const bookmarkCount = thread._count.bookmarks ?? 0;

  const isSupported = currentUserId
    ? Boolean(thread.supports?.some((item) => item.userId === currentUserId))
    : false;
  const isBookmarked = currentUserId
    ? Boolean(thread.bookmarks?.some((item) => item.userId === currentUserId))
    : false;

  return {
    id: thread.id,
    authorId: thread.authorId,
    categoryId: thread.categoryId,
    title: thread.title,
    body: thread.body,
    isPinned: thread.isPinned,
    createdAt: thread.createdAt.toISOString(),
    updatedAt: thread.updatedAt.toISOString(),
    author: sanitizeAuthorSummary(thread.author),
    category: serializeCategory(thread.category),
    replyCount,
    supportCount,
    isSupported,
    isBookmarked,
    _count: {
      replies: replyCount,
      supports: supportCount,
      bookmarks: bookmarkCount,
    },
    ...(thread.replies
      ? { replies: thread.replies.map(serializeThreadReply) }
      : {}),
  };
}

export interface EventSerializationInput extends Event {
  creator: SafeAuthorSource;
  _count: {
    rsvps: number;
  };
  rsvps?: { userId: string }[];
}

export function serializeEvent(
  event: EventSerializationInput,
  currentUserId?: string
) {
  const attendeeCount = event._count.rsvps;
  const attending = currentUserId
    ? Boolean(event.rsvps?.some((item) => item.userId === currentUserId))
    : false;

  return {
    id: event.id,
    creatorId: event.creatorId,
    title: event.title,
    description: event.description,
    format: event.format,
    location: event.location,
    eventDate: event.eventDate.toISOString(),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
    creator: sanitizeAuthorSummary(event.creator),
    attendeeCount,
    isAttending: attending,
    isRsvped: attending,
    _count: {
      rsvps: attendeeCount,
    },
  };
}

export function serializeJobPosting(
  job: JobPosting & { referrer: SafeAuthorSource }
) {
  return {
    id: job.id,
    referrerId: job.referrerId,
    roleTitle: job.roleTitle,
    company: job.company,
    workMode: job.workMode,
    location: job.location,
    description: job.description,
    applicationUrl: job.applicationUrl,
    isActive: job.isActive,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    referrer: sanitizeAuthorSummary(job.referrer),
  };
}

export function serializeAnnouncement(
  announcement: Announcement & { author: SafeAuthorSource }
) {
  return {
    id: announcement.id,
    authorId: announcement.authorId,
    title: announcement.title,
    category: announcement.category,
    body: announcement.body,
    isPinned: announcement.isPinned,
    publishedAt: announcement.publishedAt.toISOString(),
    createdAt: announcement.createdAt.toISOString(),
    updatedAt: announcement.updatedAt.toISOString(),
    author: sanitizeAuthorSummary(announcement.author),
  };
}

export function serializeNotification(notification: Notification) {
  return {
    id: notification.id,
    userId: notification.userId,
    title: notification.title,
    detail: notification.detail,
    linkUrl: notification.linkUrl,
    isRead: notification.isRead,
    createdAt: notification.createdAt.toISOString(),
  };
}
