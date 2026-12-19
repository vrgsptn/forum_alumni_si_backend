import { PermissionEffect, Role, type User } from "@prisma/client";
import { prisma } from "../../config/db";
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS_MAP,
  isSuperAdminRole,
  isValidPermission,
  PERMISSION_CATALOG,
  ROLE_METADATA,
  type AppPermission,
} from "../../config/permissions";
import {
  getRolePermissionsMap,
  invalidateRolePermissionsCache,
  resolveUserPermissions,
} from "../../config/permissionStore";
import { recordAuditLog } from "../../utils/audit";
import { AppError } from "../../utils/response";
import { sanitizeAdminUser } from "../../utils/userSerializer";
import type {
  UpdateRolePermissionsInput,
  UpdateUserPermissionsInput,
} from "./admin.schema";

const CATALOG_ROLE_ORDER: readonly Role[] = [
  Role.SUPER_ADMIN,
  Role.ADMIN_VERIFIKATOR,
  Role.ADMIN_OPERATOR,
  Role.ADMIN_VIEWER,
  Role.ALUMNI,
] as const;

const SUPER_ADMIN_ONLY_OVERRIDE_PERMISSIONS = new Set<string>([
  "admins.manage",
  "permissions.manage",
  "users.role",
]);

function parseRoleParam(rawRole: string): Role {
  if ((Object.values(Role) as string[]).includes(rawRole)) {
    return rawRole as Role;
  }
  throw new AppError(400, "INVALID_ROLE", `Role '${rawRole}' tidak valid.`);
}

async function buildRoleSummary(role: Role) {
  const [rolePermMap, userCount] = await Promise.all([
    getRolePermissionsMap(),
    role === Role.SUPER_ADMIN
      ? prisma.user.count({
          where: { role: { in: [Role.SUPER_ADMIN, Role.ADMIN] } },
        })
      : prisma.user.count({ where: { role } }),
  ]);

  const meta = ROLE_METADATA[role];
  return {
    role,
    label: meta.label,
    description: meta.description,
    isLocked: meta.isLocked,
    permissions: rolePermMap.get(role) ?? [],
    defaultPermissions: [...DEFAULT_ROLE_PERMISSIONS_MAP[role]],
    userCount,
  };
}

export async function getRbacCatalog() {
  const [rolePermMap, groupedCounts] = await Promise.all([
    getRolePermissionsMap(),
    prisma.user.groupBy({
      by: ["role"],
      _count: { _all: true },
    }),
  ]);

  const countByRole = new Map<Role, number>();
  for (const row of groupedCounts) {
    countByRole.set(row.role, row._count._all);
  }

  const roles = CATALOG_ROLE_ORDER.map((role) => {
    const meta = ROLE_METADATA[role];
    const userCount =
      role === Role.SUPER_ADMIN
        ? (countByRole.get(Role.SUPER_ADMIN) ?? 0) +
          (countByRole.get(Role.ADMIN) ?? 0)
        : (countByRole.get(role) ?? 0);

    return {
      role,
      label: meta.label,
      description: meta.description,
      isLocked: meta.isLocked,
      permissions: rolePermMap.get(role) ?? [],
      defaultPermissions: [...DEFAULT_ROLE_PERMISSIONS_MAP[role]],
      userCount,
    };
  });

  return {
    permissions: PERMISSION_CATALOG,
    roles,
  };
}

export async function updateRolePermissions(
  rawRole: string,
  input: UpdateRolePermissionsInput,
  actor: User,
  ipAddress: string | null = null
) {
  const role = parseRoleParam(rawRole);

  if (isSuperAdminRole(role)) {
    throw new AppError(
      400,
      "PROTECTED_ROLE",
      "Hak akses role Super Admin dikunci dan tidak dapat diubah."
    );
  }

  const uniquePerms = new Set<AppPermission>();
  for (const perm of input.permissions) {
    if (!isValidPermission(perm)) {
      throw new AppError(
        400,
        "INVALID_PERMISSION",
        `Permission '${perm}' tidak dikenali.`
      );
    }
    uniquePerms.add(perm);
  }

  const normalizedPermissions = ALL_PERMISSIONS.filter((p) =>
    uniquePerms.has(p)
  );

  await prisma.$transaction(async (tx) => {
    const currentRows = await tx.rolePermission.findMany({
      where: { role },
      select: { permission: true },
    });
    const currentSet = new Set(currentRows.map((r) => r.permission));
    const nextSet = new Set<string>(normalizedPermissions);

    const added = normalizedPermissions.filter((p) => !currentSet.has(p));
    const removed = Array.from(currentSet).filter((p) => !nextSet.has(p));

    await tx.rolePermission.deleteMany({ where: { role } });

    if (normalizedPermissions.length > 0) {
      await tx.rolePermission.createMany({
        data: normalizedPermissions.map((permission) => ({
          role,
          permission,
        })),
      });
    }

    await recordAuditLog(
      {
        actor,
        action: "ROLE_PERMISSIONS_UPDATED",
        targetType: "RBAC_ROLE",
        targetId: role,
        summary: `Admin memperbarui hak akses default role ${role} (${normalizedPermissions.length} izin aktif).`,
        metadata: {
          role,
          added,
          removed,
          permissions: normalizedPermissions,
        },
        ipAddress,
      },
      tx
    );
  });

  invalidateRolePermissionsCache();
  const summary = await buildRoleSummary(role);
  return { role: summary };
}

export async function resetRolePermissions(
  rawRole: string,
  actor: User,
  ipAddress: string | null = null
) {
  const role = parseRoleParam(rawRole);

  if (isSuperAdminRole(role)) {
    throw new AppError(
      400,
      "PROTECTED_ROLE",
      "Hak akses role Super Admin dikunci dan tidak dapat direset."
    );
  }

  const defaults = [...DEFAULT_ROLE_PERMISSIONS_MAP[role]];

  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { role } });

    if (defaults.length > 0) {
      await tx.rolePermission.createMany({
        data: defaults.map((permission) => ({
          role,
          permission,
        })),
      });
    }

    await recordAuditLog(
      {
        actor,
        action: "ROLE_PERMISSIONS_RESET",
        targetType: "RBAC_ROLE",
        targetId: role,
        summary: `Admin mereset hak akses role ${role} ke pengaturan default (${defaults.length} izin).`,
        metadata: {
          role,
          permissions: defaults,
        },
        ipAddress,
      },
      tx
    );
  });

  invalidateRolePermissionsCache();
  const summary = await buildRoleSummary(role);
  return { role: summary };
}

export async function getUserPermissionsDetail(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  const overrideRows = await prisma.userPermissionOverride.findMany({
    where: { userId },
    include: {
      grantedBy: {
        select: { id: true, fullName: true, email: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const resolved = await resolveUserPermissions(user, overrideRows);

  return {
    userId: user.id,
    role: user.role,
    isSuperAdmin: isSuperAdminRole(user.role),
    rolePermissions: resolved.rolePermissions,
    overrides: overrideRows.map((ov) => ({
      permission: ov.permission,
      effect: ov.effect,
      reason: ov.reason,
      updatedAt: ov.updatedAt.toISOString(),
      grantedBy: ov.grantedBy
        ? {
            id: ov.grantedBy.id,
            fullName: ov.grantedBy.fullName,
            email: ov.grantedBy.email,
          }
        : null,
    })),
    effectivePermissions: resolved.effectivePermissions,
  };
}

export async function updateUserPermissionOverrides(
  userId: string,
  input: UpdateUserPermissionsInput,
  actor: User,
  ipAddress: string | null = null
) {
  if (userId === actor.id) {
    throw new AppError(
      400,
      "CANNOT_MODIFY_OWN_PERMISSIONS",
      "Anda tidak dapat mengubah penyesuaian izin akun Anda sendiri."
    );
  }

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) {
    throw new AppError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (isSuperAdminRole(target.role)) {
    throw new AppError(
      400,
      "PROTECTED_SUPER_ADMIN",
      "Izin akun Super Admin dikunci penuh dan tidak dapat diberi override."
    );
  }

  const dedupedMap = new Map<
    AppPermission,
    { permission: AppPermission; effect: PermissionEffect; reason: string | null }
  >();
  for (const ov of input.overrides) {
    if (!isValidPermission(ov.permission)) {
      throw new AppError(
        400,
        "INVALID_PERMISSION",
        `Permission '${ov.permission}' tidak dikenali.`
      );
    }
    dedupedMap.set(ov.permission, {
      permission: ov.permission,
      effect: ov.effect,
      reason: ov.reason ?? null,
    });
  }
  const nextOverrides = Array.from(dedupedMap.values());

  const existingOverrides = await prisma.userPermissionOverride.findMany({
    where: { userId },
    select: { permission: true, effect: true, reason: true },
  });

  if (!isSuperAdminRole(actor.role)) {
    const touchesProtected =
      nextOverrides.some((ov) =>
        SUPER_ADMIN_ONLY_OVERRIDE_PERMISSIONS.has(ov.permission)
      ) ||
      existingOverrides.some((ov) =>
        SUPER_ADMIN_ONLY_OVERRIDE_PERMISSIONS.has(ov.permission)
      );

    if (touchesProtected) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "Hanya Super Admin yang dapat memberi atau mencabut izin sensitif (admins.manage, permissions.manage, users.role)."
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.userPermissionOverride.deleteMany({ where: { userId } });

    if (nextOverrides.length > 0) {
      await tx.userPermissionOverride.createMany({
        data: nextOverrides.map((ov) => ({
          userId,
          permission: ov.permission,
          effect: ov.effect,
          reason: ov.reason,
          grantedById: actor.id,
        })),
      });
    }

    await tx.notification.create({
      data: {
        userId,
        title: "Pembaruan Hak Akses Akun",
        detail:
          nextOverrides.length > 0
            ? `Administrator memperbarui ${nextOverrides.length} penyesuaian hak akses pada akun Anda.`
            : "Seluruh penyesuaian hak akses khusus akun Anda telah direset ke default role.",
        linkUrl: "/profil",
      },
    });

    await recordAuditLog(
      {
        actor,
        action: "USER_PERMISSIONS_UPDATED",
        targetType: "USER",
        targetId: userId,
        summary: `Admin memperbarui override izin ${target.fullName} (${target.email}) menjadi ${nextOverrides.length} aturan.`,
        metadata: {
          before: existingOverrides,
          after: nextOverrides,
        },
        ipAddress,
      },
      tx
    );
  });

  const refreshedOverrides = await prisma.userPermissionOverride.findMany({
    where: { userId },
    include: {
      grantedBy: {
        select: { id: true, fullName: true, email: true },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  const resolved = await resolveUserPermissions(target, refreshedOverrides);
  const serializedOverrides = refreshedOverrides.map((ov) => ({
    permission: ov.permission,
    effect: ov.effect,
    reason: ov.reason,
    updatedAt: ov.updatedAt.toISOString(),
    grantedBy: ov.grantedBy
      ? {
          id: ov.grantedBy.id,
          fullName: ov.grantedBy.fullName,
          email: ov.grantedBy.email,
        }
      : null,
  }));

  return {
    userId: target.id,
    role: target.role,
    isSuperAdmin: false,
    rolePermissions: resolved.rolePermissions,
    overrides: serializedOverrides,
    effectivePermissions: resolved.effectivePermissions,
    user: sanitizeAdminUser(target, {
      permissions: resolved.effectivePermissions,
      rolePermissions: resolved.rolePermissions,
      permissionOverrides: serializedOverrides,
      overrideCount: serializedOverrides.length,
    }),
  };
}
