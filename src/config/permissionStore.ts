import { PermissionEffect, Role, type User } from "@prisma/client";
import { prisma } from "./db";
import {
  ALL_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS_MAP,
  isSuperAdminRole,
  isValidPermission,
  type AppPermission,
} from "./permissions";

export interface PermissionOverrideItem {
  permission: string;
  effect: PermissionEffect;
  reason: string | null;
  updatedAt: Date;
}

const CACHE_TTL_MS = 30 * 1000;

let cachedRolePermissionsMap: Map<Role, AppPermission[]> | null = null;
let cachedAt = 0;

function normalizePermissionOrder(perms: Iterable<string>): AppPermission[] {
  const validSet = new Set<string>();
  for (const p of perms) {
    if (isValidPermission(p)) {
      validSet.add(p);
    }
  }
  return ALL_PERMISSIONS.filter((perm) => validSet.has(perm));
}

export function invalidateRolePermissionsCache(): void {
  cachedRolePermissionsMap = null;
  cachedAt = 0;
}

export async function getRolePermissionsMap(): Promise<Map<Role, AppPermission[]>> {
  const now = Date.now();
  if (cachedRolePermissionsMap && now - cachedAt < CACHE_TTL_MS) {
    return cachedRolePermissionsMap;
  }

  const rows = await prisma.rolePermission.findMany({
    select: { role: true, permission: true },
  });

  const nextMap = new Map<Role, AppPermission[]>();

  if (rows.length === 0) {
    for (const role of Object.values(Role)) {
      nextMap.set(role, normalizePermissionOrder(DEFAULT_ROLE_PERMISSIONS_MAP[role]));
    }
  } else {
    const grouped = new Map<Role, Set<string>>();
    for (const role of Object.values(Role)) {
      grouped.set(role, new Set<string>());
    }
    for (const row of rows) {
      if (isValidPermission(row.permission)) {
        grouped.get(row.role)?.add(row.permission);
      }
    }
    for (const role of Object.values(Role)) {
      if (isSuperAdminRole(role)) {
        nextMap.set(role, [...ALL_PERMISSIONS]);
      } else {
        nextMap.set(role, normalizePermissionOrder(grouped.get(role) ?? []));
      }
    }
  }

  cachedRolePermissionsMap = nextMap;
  cachedAt = now;
  return nextMap;
}

export function computeEffectivePermissions(
  role: Role,
  rolePermMap: Map<Role, AppPermission[]>,
  overrides: ReadonlyArray<Pick<PermissionOverrideItem, "permission" | "effect">>
): {
  rolePermissions: AppPermission[];
  effectivePermissions: AppPermission[];
} {
  if (isSuperAdminRole(role)) {
    return {
      rolePermissions: [...ALL_PERMISSIONS],
      effectivePermissions: [...ALL_PERMISSIONS],
    };
  }

  const rolePermissions = normalizePermissionOrder(rolePermMap.get(role) ?? []);
  const effectiveSet = new Set<string>(rolePermissions);

  for (const override of overrides) {
    if (!isValidPermission(override.permission)) continue;
    if (override.effect === PermissionEffect.GRANT) {
      effectiveSet.add(override.permission);
    } else if (override.effect === PermissionEffect.REVOKE) {
      effectiveSet.delete(override.permission);
    }
  }

  return {
    rolePermissions,
    effectivePermissions: normalizePermissionOrder(effectiveSet),
  };
}

export async function resolveUserPermissions(
  user: Pick<User, "id" | "role">,
  existingOverrides?: PermissionOverrideItem[]
): Promise<{
  rolePermissions: AppPermission[];
  overrides: PermissionOverrideItem[];
  effectivePermissions: AppPermission[];
}> {
  const [rolePermMap, overrides] = await Promise.all([
    getRolePermissionsMap(),
    existingOverrides !== undefined
      ? Promise.resolve(existingOverrides)
      : prisma.userPermissionOverride.findMany({
          where: { userId: user.id },
          select: {
            permission: true,
            effect: true,
            reason: true,
            updatedAt: true,
          },
          orderBy: { updatedAt: "desc" },
        }),
  ]);

  const { rolePermissions, effectivePermissions } = computeEffectivePermissions(
    user.role,
    rolePermMap,
    overrides
  );

  return {
    rolePermissions,
    overrides,
    effectivePermissions,
  };
}

export async function resolveUsersPermissionsBatch(
  users: ReadonlyArray<Pick<User, "id" | "role">>
): Promise<
  Map<
    string,
    {
      rolePermissions: AppPermission[];
      overrides: PermissionOverrideItem[];
      effectivePermissions: AppPermission[];
    }
  >
> {
  const result = new Map<
    string,
    {
      rolePermissions: AppPermission[];
      overrides: PermissionOverrideItem[];
      effectivePermissions: AppPermission[];
    }
  >();

  if (users.length === 0) {
    return result;
  }

  const userIds = users.map((u) => u.id);
  const [rolePermMap, allOverrides] = await Promise.all([
    getRolePermissionsMap(),
    prisma.userPermissionOverride.findMany({
      where: { userId: { in: userIds } },
      select: {
        userId: true,
        permission: true,
        effect: true,
        reason: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const overridesByUser = new Map<string, PermissionOverrideItem[]>();
  for (const ov of allOverrides) {
    const list = overridesByUser.get(ov.userId) ?? [];
    list.push({
      permission: ov.permission,
      effect: ov.effect,
      reason: ov.reason,
      updatedAt: ov.updatedAt,
    });
    overridesByUser.set(ov.userId, list);
  }

  for (const user of users) {
    const userOverrides = overridesByUser.get(user.id) ?? [];
    const { rolePermissions, effectivePermissions } = computeEffectivePermissions(
      user.role,
      rolePermMap,
      userOverrides
    );
    result.set(user.id, {
      rolePermissions,
      overrides: userOverrides,
      effectivePermissions,
    });
  }

  return result;
}

export function hasEffectivePermission(
  perms: ReadonlySet<AppPermission> | readonly AppPermission[] | undefined | null,
  permission: AppPermission
): boolean {
  if (!perms) return false;
  if (perms instanceof Set) {
    return perms.has(permission);
  }
  return (perms as readonly AppPermission[]).includes(permission);
}
