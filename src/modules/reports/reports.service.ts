import { Role, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import { notifyActiveAdmins } from "../../utils/adminNotify";
import { recordAuditLog } from "../../utils/audit";
import { serializeUserReport } from "../../utils/serializers";
import type { CreateUserReportInput } from "./reports.schema";

export async function createUserReport(
  user: User,
  input: CreateUserReportInput,
  ipAddress: string | null
) {
  const created = await prisma.$transaction(async (tx) => {
    const reportRow = await tx.userReport.create({
      data: {
        reporterId: user.id,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        subject: input.subject,
        description: input.description,
      },
      include: {
        assignedTo: {
          select: { id: true, fullName: true, email: true, role: true },
        },
      },
    });

    await notifyActiveAdmins(
      {
        roles: [
          Role.ADMIN,
          Role.SUPER_ADMIN,
          Role.ADMIN_OPERATOR,
          Role.ADMIN_VERIFIKATOR,
        ],
        title: "Masukan atau laporan baru",
        detail: `${user.fullName} mengirim laporan: "${input.subject}".`,
        linkUrl: "/admin/feedback",
      },
      tx
    );

    await recordAuditLog(
      {
        actor: user,
        action: "USER_REPORT_SUBMITTED",
        targetType: "REPORT",
        targetId: reportRow.id,
        summary: `${user.fullName} mengirim laporan (${input.targetType}): ${input.subject}.`,
        metadata: { targetType: input.targetType, targetId: input.targetId },
        ipAddress,
      },
      tx
    );

    return reportRow;
  });

  return serializeUserReport(created);
}

export async function listMyReports(userId: string) {
  const rows = await prisma.userReport.findMany({
    where: { reporterId: userId },
    include: {
      assignedTo: {
        select: { id: true, fullName: true, email: true, role: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(serializeUserReport);
}
