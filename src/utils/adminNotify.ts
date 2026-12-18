import { AccountStatus, Prisma, PrismaClient, Role } from "@prisma/client";
import { prisma } from "../config/db";

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

export async function notifyActiveAdmins(
  params: {
    roles: Role[];
    title: string;
    detail: string;
    linkUrl: string;
  },
  db: PrismaExecutor = prisma
) {
  const admins = await db.user.findMany({
    where: {
      role: { in: params.roles },
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    select: { id: true },
  });

  if (admins.length === 0) return;

  await db.notification.createMany({
    data: admins.map((admin) => ({
      userId: admin.id,
      title: params.title,
      detail: params.detail,
      linkUrl: params.linkUrl,
    })),
  });
}
