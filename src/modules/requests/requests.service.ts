import { Prisma, Role, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import { notifyActiveAdmins } from "../../utils/adminNotify";
import { recordAuditLog } from "../../utils/audit";
import { serializeProfileChangeRequest } from "../../utils/serializers";
import type { CreateChangeRequestInput } from "./requests.schema";

export async function createProfileChangeRequest(
  user: User,
  input: CreateChangeRequestInput,
  ipAddress: string | null
) {
  const created = await prisma.$transaction(async (tx) => {
    const requestRow = await tx.profileChangeRequest.create({
      data: {
        userId: user.id,
        type: input.type,
        payload: input.payload as Prisma.InputJsonValue,
        reason: input.reason,
      },
      include: {
        reviewedBy: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    });

    await notifyActiveAdmins(
      {
        roles: [
          Role.ADMIN,
          Role.SUPER_ADMIN,
          Role.ADMIN_VERIFIKATOR,
          Role.ADMIN_OPERATOR,
        ],
        title: "Pengajuan perubahan data baru",
        detail: `${user.fullName} mengajukan permohonan ${input.type}.`,
        linkUrl: "/admin/requests",
      },
      tx
    );

    await recordAuditLog(
      {
        actor: user,
        action: "CHANGE_REQUEST_SUBMITTED",
        targetType: "CHANGE_REQUEST",
        targetId: requestRow.id,
        summary: `${user.fullName} mengajukan ${input.type}.`,
        metadata: { type: input.type },
        ipAddress,
      },
      tx
    );

    return requestRow;
  });

  return serializeProfileChangeRequest(created);
}

export async function listMyChangeRequests(userId: string) {
  const rows = await prisma.profileChangeRequest.findMany({
    where: { userId },
    include: {
      reviewedBy: {
        select: { id: true, fullName: true, email: true, role: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeProfileChangeRequest);
}
