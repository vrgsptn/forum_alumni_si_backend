import type {
  Announcement,
  AuditLog,
  Category,
  ContentComment,
  Event,
  JobPosting,
  Notification,
  ProfileChangeRequest,
  RegistrationStatusHistory,
  Thread,
  ThreadReply,
  User,
  UserReport,
} from "@prisma/client";
import { buildUserMediaUrls } from "./userSerializer";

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
  | "avatarPath"
  | "updatedAt"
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
  avatarPath: true,
  updatedAt: true,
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
  const { avatarUrl } = buildUserMediaUrls(user);
  return {
    id: user.id,
    nim: user.nim,
    fullName: user.fullName,
    initials: computeInitials(user.fullName),
    avatarUrl,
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

export interface ThreadReplySerializationInput extends ThreadReply {
  author: SafeAuthorSource;
  _count?: {
    likes?: number;
    children?: number;
  };
  likes?: { userId: string }[];
  children?: ThreadReplySerializationInput[];
}

export interface SerializedThreadReply {
  id: string;
  threadId: string;
  authorId: string;
  parentId: string | null;
  content: string;
  isPinned: boolean;
  likeCount: number;
  isLiked: boolean;
  replyCount: number;
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
  author: ReturnType<typeof sanitizeAuthorSummary>;
  replies?: SerializedThreadReply[];
}

export function serializeThreadReply(
  reply: ThreadReplySerializationInput,
  currentUserId?: string
): SerializedThreadReply {
  const likeCount = reply._count?.likes ?? reply.likes?.length ?? 0;
  const replyCount = reply._count?.children ?? reply.children?.length ?? 0;
  const isLiked = currentUserId
    ? Boolean(reply.likes?.some((item) => item.userId === currentUserId))
    : false;
  const isEdited = reply.updatedAt.getTime() - reply.createdAt.getTime() > 1000;

  return {
    id: reply.id,
    threadId: reply.threadId,
    authorId: reply.authorId,
    parentId: reply.parentId,
    content: reply.content,
    isPinned: reply.isPinned,
    likeCount,
    isLiked,
    replyCount,
    isEdited,
    createdAt: reply.createdAt.toISOString(),
    updatedAt: reply.updatedAt.toISOString(),
    author: sanitizeAuthorSummary(reply.author),
    ...(reply.children
      ? {
          replies: reply.children.map((child) =>
            serializeThreadReply(child, currentUserId)
          ),
        }
      : {}),
  };
}

export interface ContentCommentSerializationInput extends ContentComment {
  author: SafeAuthorSource;
  _count?: {
    likes?: number;
    children?: number;
  };
  likes?: { userId: string }[];
  children?: ContentCommentSerializationInput[];
}

export interface SerializedContentComment {
  id: string;
  targetType: ContentComment["targetType"];
  targetId: string;
  authorId: string;
  parentId: string | null;
  content: string;
  isPinned: boolean;
  likeCount: number;
  isLiked: boolean;
  replyCount: number;
  isEdited: boolean;
  createdAt: string;
  updatedAt: string;
  author: ReturnType<typeof sanitizeAuthorSummary>;
  replies?: SerializedContentComment[];
}

export function serializeContentComment(
  comment: ContentCommentSerializationInput,
  currentUserId?: string
): SerializedContentComment {
  const likeCount = comment._count?.likes ?? comment.likes?.length ?? 0;
  const replyCount = comment._count?.children ?? comment.children?.length ?? 0;
  const isLiked = currentUserId
    ? Boolean(comment.likes?.some((item) => item.userId === currentUserId))
    : false;
  const isEdited = comment.updatedAt.getTime() - comment.createdAt.getTime() > 1000;

  return {
    id: comment.id,
    targetType: comment.targetType,
    targetId: comment.targetId,
    authorId: comment.authorId,
    parentId: comment.parentId,
    content: comment.content,
    isPinned: comment.isPinned,
    likeCount,
    isLiked,
    replyCount,
    isEdited,
    createdAt: comment.createdAt.toISOString(),
    updatedAt: comment.updatedAt.toISOString(),
    author: sanitizeAuthorSummary(comment.author),
    ...(comment.children
      ? {
          replies: comment.children.map((child) =>
            serializeContentComment(child, currentUserId)
          ),
        }
      : {}),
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
  replies?: ThreadReplySerializationInput[];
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
    moderationStatus: thread.moderationStatus,
    moderationNote: thread.moderationNote,
    moderatedById: thread.moderatedById,
    moderatedAt: thread.moderatedAt ? thread.moderatedAt.toISOString() : null,
    lastEditedAt: thread.lastEditedAt ? thread.lastEditedAt.toISOString() : null,
    isEdited: Boolean(thread.lastEditedAt),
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
      ? {
          replies: thread.replies.map((reply) =>
            serializeThreadReply(reply, currentUserId)
          ),
        }
      : {}),
  };
}

export interface EventSerializationInput extends Event {
  creator: SafeAuthorSource;
  _count: {
    rsvps: number;
    comments?: number;
  };
  rsvps?: { userId: string }[];
  commentCount?: number;
}

export function serializeEvent(
  event: EventSerializationInput,
  currentUserId?: string
) {
  const attendeeCount = event._count.rsvps;
  const attending = currentUserId
    ? Boolean(event.rsvps?.some((item) => item.userId === currentUserId))
    : false;
  const commentCount = event.commentCount ?? event._count.comments;

  return {
    id: event.id,
    creatorId: event.creatorId,
    title: event.title,
    description: event.description,
    format: event.format,
    location: event.location,
    eventDate: event.eventDate.toISOString(),
    moderationStatus: event.moderationStatus,
    moderationNote: event.moderationNote,
    moderatedById: event.moderatedById,
    moderatedAt: event.moderatedAt ? event.moderatedAt.toISOString() : null,
    lastEditedAt: event.lastEditedAt ? event.lastEditedAt.toISOString() : null,
    isEdited: Boolean(event.lastEditedAt),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
    creator: sanitizeAuthorSummary(event.creator),
    attendeeCount,
    isAttending: attending,
    isRsvped: attending,
    ...(commentCount !== undefined ? { commentCount, replyCount: commentCount } : {}),
    _count: {
      rsvps: attendeeCount,
      ...(commentCount !== undefined ? { comments: commentCount } : {}),
    },
  };
}

export interface JobSerializationInput extends JobPosting {
  referrer: SafeAuthorSource;
  _count?: {
    comments?: number;
  };
  commentCount?: number;
}

export function serializeJobPosting(job: JobSerializationInput) {
  const commentCount = job.commentCount ?? job._count?.comments;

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
    moderationStatus: job.moderationStatus,
    moderationNote: job.moderationNote,
    moderatedById: job.moderatedById,
    moderatedAt: job.moderatedAt ? job.moderatedAt.toISOString() : null,
    lastEditedAt: job.lastEditedAt ? job.lastEditedAt.toISOString() : null,
    isEdited: Boolean(job.lastEditedAt),
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    referrer: sanitizeAuthorSummary(job.referrer),
    ...(commentCount !== undefined ? { commentCount, replyCount: commentCount } : {}),
  };
}

export function serializeRegistrationHistory(
  entry: RegistrationStatusHistory & {
    changedBy?: Pick<User, "id" | "fullName" | "email" | "role"> | null;
  },
  options: { includeInternalNote?: boolean } = {}
) {
  return {
    id: entry.id,
    userId: entry.userId,
    fromStatus: entry.fromStatus,
    toStatus: entry.toStatus,
    changedById: entry.changedById,
    changedBy: entry.changedBy
      ? {
          id: entry.changedBy.id,
          fullName: entry.changedBy.fullName,
          email: entry.changedBy.email,
          role: entry.changedBy.role,
        }
      : null,
    reason: entry.reason,
    ...(options.includeInternalNote ? { internalNote: entry.internalNote } : {}),
    createdAt: entry.createdAt.toISOString(),
  };
}

export function serializeProfileChangeRequest(
  reqItem: ProfileChangeRequest & {
    user?: SafeAuthorSource & { email?: string };
    reviewedBy?: Pick<User, "id" | "fullName" | "email" | "role"> | null;
  }
) {
  return {
    id: reqItem.id,
    userId: reqItem.userId,
    type: reqItem.type,
    payload: reqItem.payload,
    reason: reqItem.reason,
    status: reqItem.status,
    reviewedById: reqItem.reviewedById,
    reviewedBy: reqItem.reviewedBy
      ? {
          id: reqItem.reviewedBy.id,
          fullName: reqItem.reviewedBy.fullName,
          email: reqItem.reviewedBy.email,
          role: reqItem.reviewedBy.role,
        }
      : null,
    reviewNote: reqItem.reviewNote,
    reviewedAt: reqItem.reviewedAt ? reqItem.reviewedAt.toISOString() : null,
    createdAt: reqItem.createdAt.toISOString(),
    updatedAt: reqItem.updatedAt.toISOString(),
    ...(reqItem.user
      ? {
          user: {
            ...sanitizeAuthorSummary(reqItem.user),
            ...(reqItem.user.email ? { email: reqItem.user.email } : {}),
          },
        }
      : {}),
  };
}

export function serializeUserReport(
  report: UserReport & {
    reporter?: SafeAuthorSource & { email?: string };
    assignedTo?: Pick<User, "id" | "fullName" | "email" | "role"> | null;
  }
) {
  return {
    id: report.id,
    reporterId: report.reporterId,
    targetType: report.targetType,
    targetId: report.targetId,
    subject: report.subject,
    description: report.description,
    status: report.status,
    assignedToId: report.assignedToId,
    assignedTo: report.assignedTo
      ? {
          id: report.assignedTo.id,
          fullName: report.assignedTo.fullName,
          email: report.assignedTo.email,
          role: report.assignedTo.role,
        }
      : null,
    resolutionNote: report.resolutionNote,
    resolvedAt: report.resolvedAt ? report.resolvedAt.toISOString() : null,
    createdAt: report.createdAt.toISOString(),
    updatedAt: report.updatedAt.toISOString(),
    ...(report.reporter
      ? {
          reporter: {
            ...sanitizeAuthorSummary(report.reporter),
            ...(report.reporter.email ? { email: report.reporter.email } : {}),
          },
        }
      : {}),
  };
}

export function serializeAuditLog(log: AuditLog) {
  return {
    id: log.id,
    actorId: log.actorId,
    actorEmail: log.actorEmail,
    actorRole: log.actorRole,
    action: log.action,
    targetType: log.targetType,
    targetId: log.targetId,
    summary: log.summary,
    metadata: log.metadata,
    ipAddress: log.ipAddress,
    createdAt: log.createdAt.toISOString(),
  };
}

export interface AnnouncementSerializationInput extends Announcement {
  author: SafeAuthorSource;
  _count?: {
    comments?: number;
  };
  commentCount?: number;
}

export function serializeAnnouncement(announcement: AnnouncementSerializationInput) {
  const commentCount = announcement.commentCount ?? announcement._count?.comments;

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
    ...(commentCount !== undefined ? { commentCount, replyCount: commentCount } : {}),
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
