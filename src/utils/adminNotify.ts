import {
  AccountStatus,
  PermissionEffect,
  Prisma,
  PrismaClient,
  Role,
} from "@prisma/client";
import { prisma } from "../config/db";
import { ADMIN_ROLES, type AppPermission } from "../config/permissions";
import { resolveUsersPermissionsBatch } from "../config/permissionStore";

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

export async function notifyActiveAdmins(
  params: {
    permission?: AppPermission;
    roles?: Role[];
    title: string;
    detail: string;
    linkUrl: string;
  },
  db: PrismaExecutor = prisma
) {
  let targetUserIds: string[] = [];

  if (params.permission) {
    const candidates = await db.user.findMany({
      where: {
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
        OR: [
          { role: { in: [...ADMIN_ROLES] } },
          {
            permissionOverrides: {
              some: {
                permission: params.permission,
                effect: PermissionEffect.GRANT,
              },
            },
          },
        ],
      },
      select: { id: true, role: true },
    });

    if (candidates.length === 0) return;

    const permsMap = await resolveUsersPermissionsBatch(candidates);
    targetUserIds = candidates
      .filter((candidate) =>
        permsMap.get(candidate.id)?.effectivePermissions.includes(params.permission!)
      )
      .map((candidate) => candidate.id);
  } else if (params.roles && params.roles.length > 0) {
    const admins = await db.user.findMany({
      where: {
        role: { in: params.roles },
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
      },
      select: { id: true },
    });
    targetUserIds = admins.map((a) => a.id);
  }

  if (targetUserIds.length === 0) return;

  await db.notification.createMany({
    data: targetUserIds.map((userId) => ({
      userId,
      title: params.title,
      detail: params.detail,
      linkUrl: params.linkUrl,
    })),
  });
}
