import { Prisma, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import { hasPermission, isAdminRole } from "../../config/permissions";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import { authorSummarySelect, serializeEvent } from "../../utils/serializers";
import type { CreateEventInput, UpdateEventInput } from "./events.schema";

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

export async function listEvents(currentUserId?: string) {
  const events = await prisma.event.findMany({
    include: buildEventInclude(currentUserId),
    orderBy: { eventDate: "asc" },
  });

  return events.map((ev) => serializeEvent(ev, currentUserId));
}

export async function createEvent(
  user: User,
  input: CreateEventInput,
  ipAddress: string | null = null
) {
  if (!isAdminRole(user.role) && !user.isVerified) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Hanya anggota terverifikasi atau administrator yang dapat membuat agenda."
    );
  }

  const created = await prisma.event.create({
    data: {
      creatorId: user.id,
      title: input.title,
      description: input.description,
      format: input.format,
      location: input.location,
      eventDate: input.eventDate,
    },
    include: buildEventInclude(user.id),
  });

  if (isAdminRole(user.role)) {
    await recordAuditLog({
      actor: user,
      action: "EVENT_CREATED",
      targetType: "EVENT",
      targetId: created.id,
      summary: `Admin membuat acara '${created.title}'.`,
      ipAddress,
    });
  }

  return serializeEvent(created, user.id);
}

export async function updateEvent(
  eventId: string,
  user: User,
  input: UpdateEventInput,
  ipAddress: string | null = null
) {
  const existing = await prisma.event.findUnique({
    where: { id: eventId },
  });
  if (!existing) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  if (existing.creatorId !== user.id && !hasPermission(user.role, "content.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengubah kegiatan ini."
    );
  }

  const updated = await prisma.event.update({
    where: { id: eventId },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.format !== undefined ? { format: input.format } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.eventDate !== undefined ? { eventDate: input.eventDate } : {}),
    },
    include: buildEventInclude(user.id),
  });

  if (isAdminRole(user.role)) {
    await recordAuditLog({
      actor: user,
      action: "EVENT_UPDATED",
      targetType: "EVENT",
      targetId: updated.id,
      summary: `Admin memperbarui acara '${updated.title}'.`,
      ipAddress,
    });
  }

  return serializeEvent(updated, user.id);
}

export async function deleteEvent(
  eventId: string,
  user: User,
  ipAddress: string | null = null
) {
  const existing = await prisma.event.findUnique({
    where: { id: eventId },
  });
  if (!existing) {
    throw new AppError(404, "EVENT_NOT_FOUND", "Kegiatan tidak ditemukan.");
  }

  if (existing.creatorId !== user.id && !hasPermission(user.role, "content.manage")) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk menghapus kegiatan ini."
    );
  }

  await prisma.event.delete({
    where: { id: eventId },
  });

  if (isAdminRole(user.role)) {
    await recordAuditLog({
      actor: user,
      action: "EVENT_DELETED",
      targetType: "EVENT",
      targetId: eventId,
      summary: `Admin menghapus acara '${existing.title}'.`,
      ipAddress,
    });
  }
}

export async function toggleEventRsvp(eventId: string, userId: string) {
  const existingEvent = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true },
  });
  if (!existingEvent) {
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
