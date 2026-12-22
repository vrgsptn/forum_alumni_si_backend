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
import { authorSummarySelect, serializeEvent } from "../../utils/serializers";
import { getCommentCountsMap } from "../comments/comments.service";
import type {
  CreateEventInput,
  ListEventsQueryInput,
  UpdateEventInput,
} from "./events.schema";

function buildEventInclude(currentUserId?: string) {
  return {
    creator: { select: authorSummarySelect },
    _count: {
      select: {
        rsvps: true,
      },
    },
    ...(currentUserId
      ? {
          rsvps: {
            where: { userId: currentUserId },
            select: { userId: true },
          },
        }
      : {}),
  } satisfies Prisma.EventInclude;
}

export async function listEvents(
  query: ListEventsQueryInput,
  currentUserId?: string
) {
  if (query.mine && !currentUserId) {
    return [];
  }

  const where: Prisma.EventWhereInput =
    query.mine && currentUserId
      ? { creatorId: currentUserId }
      : { moderationStatus: ModerationStatus.APPROVED };

  const events = await prisma.event.findMany({
    where,
    include: buildEventInclude(currentUserId),
    orderBy: { eventDate: "asc" },
  });

  const countsMap = await getCommentCountsMap(
    CommentTargetType.EVENT,
    events.map((ev) => ev.id)
  );

  return events.map((ev) =>
    serializeEvent(
      { ...ev, commentCount: countsMap.get(ev.id) ?? 0 },
      currentUserId
    )
  );
}

export async function getEventById(
  eventId: string,
  userId: string,
  actorPermissions: ReadonlySet<AppPermission>
) {
  const ev = await prisma.event.findUnique({
    where: { id: eventId },
    include: buildEventInclude(userId),
  });

  if (
    !ev ||
    (ev.moderationStatus !== ModerationStatus.APPROVED &&
      ev.creatorId !== userId &&
      !actorPermissions.has("content.manage"))
  ) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  const commentCount = await prisma.contentComment.count({
    where: {
      targetType: CommentTargetType.EVENT,
      targetId: ev.id,
    },
  });

  return serializeEvent({ ...ev, commentCount }, userId);
}

export async function createEvent(
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: CreateEventInput,
  ipAddress: string | null = null
) {
  const autoApproved = actorPermissions.has("content.manage");
  const moderationStatus = autoApproved
    ? ModerationStatus.APPROVED
    : ModerationStatus.PENDING;

  const created = await prisma.$transaction(async (tx) => {
    const ev = await tx.event.create({
      data: {
        creatorId: user.id,
        title: input.title,
        description: input.description,
        format: input.format,
        location: input.location,
        eventDate: input.eventDate,
        moderationStatus,
      },
      include: buildEventInclude(user.id),
    });

    if (!autoApproved) {
      await notifyActiveAdmins(
        {
          permission: "content.manage",
          title: "Kegiatan baru menunggu moderasi",
          detail: `${user.fullName} mengajukan agenda '${ev.title}'.`,
          linkUrl: "/admin/requests?tab=events",
        },
        tx
      );
    }

    if (actorPermissions.has("admin.access")) {
      await recordAuditLog(
        {
          actor: user,
          action: "EVENT_CREATED",
          targetType: "EVENT",
          targetId: ev.id,
          summary: `Admin membuat acara '${ev.title}'.`,
          ipAddress,
        },
        tx
      );
    }

    return ev;
  });

  return serializeEvent({ ...created, commentCount: 0 }, user.id);
}

export async function updateEvent(
  eventId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: UpdateEventInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.event.findUnique({
    where: { id: eventId },
  });
  if (!existing) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  const canManageContent = actorPermissions.has("content.manage");
  if (existing.creatorId !== user.id && !canManageContent) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah kegiatan ini."
    );
  }

  const hasContentEdit =
    input.title !== undefined ||
    input.description !== undefined ||
    input.format !== undefined ||
    input.location !== undefined ||
    input.eventDate !== undefined;

  const shouldResubmit =
    hasContentEdit &&
    !canManageContent &&
    existing.moderationStatus === ModerationStatus.REJECTED;

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.event.update({
      where: { id: eventId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.format !== undefined ? { format: input.format } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.eventDate !== undefined ? { eventDate: input.eventDate } : {}),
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
      include: buildEventInclude(user.id),
    });

    if (shouldResubmit) {
      await notifyActiveAdmins(
        {
          permission: "content.manage",
          title: "Kegiatan diperbarui dan menunggu moderasi ulang",
          detail: `${user.fullName} memperbarui agenda '${saved.title}' yang sebelumnya ditolak.`,
          linkUrl: "/admin/requests?tab=events",
        },
        tx
      );
    }

    if (actorPermissions.has("admin.access")) {
      await recordAuditLog(
        {
          actor: user,
          action: "EVENT_UPDATED",
          targetType: "EVENT",
          targetId: saved.id,
          summary: `Admin memperbarui acara '${saved.title}'.`,
          ipAddress,
        },
        tx
      );
    }

    return saved;
  });

  return serializeEvent(updated, user.id);
}

export async function deleteEvent(
  eventId: string,
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  ipAddress: string | null = null
) {
  const existing = await prisma.event.findUnique({
    where: { id: eventId },
  });
  if (!existing) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  if (
    existing.creatorId !== user.id &&
    !actorPermissions.has("content.manage")
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus kegiatan ini."
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.contentComment.deleteMany({
      where: {
        targetType: CommentTargetType.EVENT,
        targetId: eventId,
      },
    });

    await tx.event.delete({
      where: { id: eventId },
    });

    if (actorPermissions.has("admin.access")) {
      await recordAuditLog(
        {
          actor: user,
          action: "EVENT_DELETED",
          targetType: "EVENT",
          targetId: eventId,
          summary: `Admin menghapus acara '${existing.title}'.`,
          ipAddress,
        },
        tx
      );
    }
  });
}

export async function toggleEventRsvp(
  eventId: string,
  userId: string,
  actorPermissions?: ReadonlySet<AppPermission>
) {
  const existingEvent = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, creatorId: true, moderationStatus: true },
  });
  if (
    !existingEvent ||
    (existingEvent.moderationStatus !== ModerationStatus.APPROVED &&
      existingEvent.creatorId !== userId &&
      !actorPermissions?.has("content.manage"))
  ) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  return prisma.$transaction(async (tx) => {
    const existingRsvp = await tx.eventRsvp.findUnique({
      where: {
        eventId_userId: { eventId, userId },
      },
    });

    let attending = false;
    if (existingRsvp) {
      await tx.eventRsvp.delete({
        where: { id: existingRsvp.id },
      });
      attending = false;
    } else {
      await tx.eventRsvp.create({
        data: { eventId, userId, status: "GOING" },
      });
      attending = true;
    }

    const attendeeCount = await tx.eventRsvp.count({
      where: { eventId },
    });

    return {
      attending,
      isRsvped: attending,
      attendeeCount,
    };
  });
}
