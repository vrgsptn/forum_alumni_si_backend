import { ChangeRequestType, Prisma, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import type { AppPermission } from "../../config/permissions";
import { isVerifiedStatus } from "../../middleware/auth";
import { notifyActiveAdmins } from "../../utils/adminNotify";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import { serializeProfileChangeRequest } from "../../utils/serializers";
import type { CreateChangeRequestInput } from "./requests.schema";

export async function createProfileChangeRequest(
  user: User,
  actorPermissions: ReadonlySet<AppPermission>,
  input: CreateChangeRequestInput,
  ipAddress: string | null
) {
  if (
    !actorPermissions.has("admin.access") &&
    !isVerifiedStatus(user) &&
    input.type !== ChangeRequestType.ACCOUNT_DELETION
  ) {
    throw new AppError(
      403,
      "VERIFICATION_REQUIRED",
      "Akun yang belum terverifikasi hanya dapat mengajukan penghapusan akun. Perbaikan data sebelum disetujui dilakukan melalui formulir Pengajuan Ulang Verifikasi di halaman Profil."
    );
  }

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
        permission: "requests.review",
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
