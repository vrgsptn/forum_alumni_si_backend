import { Role } from "@prisma/client";

export const ADMIN_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.SUPER_ADMIN,
  Role.ADMIN_VERIFIKATOR,
  Role.ADMIN_OPERATOR,
  Role.ADMIN_VIEWER,
] as const;

export type AdminPermission =
  | "admin.access"
  | "registrations.read"
  | "registrations.review"
  | "users.read"
  | "users.write"
  | "users.delete"
  | "users.role"
  | "admins.manage"
  | "content.manage"
  | "requests.read"
  | "requests.review"
  | "reports.read"
  | "reports.manage"
  | "registry.read"
  | "registry.write"
  | "analytics.read"
  | "export.data"
  | "audit.read";

const SUPER_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  "admin.access",
  "registrations.read",
  "registrations.review",
  "users.read",
  "users.write",
  "users.delete",
  "users.role",
  "admins.manage",
  "content.manage",
  "requests.read",
  "requests.review",
  "reports.read",
  "reports.manage",
  "registry.read",
  "registry.write",
  "analytics.read",
  "export.data",
  "audit.read",
];

const ROLE_PERMISSIONS_MAP: Record<Role, readonly AdminPermission[]> = {
  [Role.ALUMNI]: [],
  [Role.ADMIN]: SUPER_ADMIN_PERMISSIONS,
  [Role.SUPER_ADMIN]: SUPER_ADMIN_PERMISSIONS,
  [Role.ADMIN_VERIFIKATOR]: [
    "admin.access",
    "registrations.read",
    "registrations.review",
    "users.read",
    "requests.read",
    "requests.review",
    "reports.read",
    "registry.read",
    "registry.write",
    "analytics.read",
  ],
  [Role.ADMIN_OPERATOR]: [
    "admin.access",
    "registrations.read",
    "users.read",
    "users.write",
    "content.manage",
    "requests.read",
    "requests.review",
    "reports.read",
    "reports.manage",
    "registry.read",
    "registry.write",
    "analytics.read",
    "export.data",
  ],
  [Role.ADMIN_VIEWER]: [
    "admin.access",
    "registrations.read",
    "users.read",
    "requests.read",
    "reports.read",
    "registry.read",
    "analytics.read",
    "export.data",
    "audit.read",
  ],
};

export function isAdminRole(role: Role | string | undefined | null): boolean {
  if (!role) return false;
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

export function isSuperAdminRole(role: Role | string | undefined | null): boolean {
  return role === Role.SUPER_ADMIN || role === Role.ADMIN;
}

export function getRolePermissions(
  role: Role | string | undefined | null
): AdminPermission[] {
  if (!role || !(role in ROLE_PERMISSIONS_MAP)) {
    return [];
  }
  return [...ROLE_PERMISSIONS_MAP[role as Role]];
}

export function hasPermission(
  role: Role | string | undefined | null,
  permission: AdminPermission
): boolean {
  if (!role || !(role in ROLE_PERMISSIONS_MAP)) {
    return false;
  }
  return ROLE_PERMISSIONS_MAP[role as Role].includes(permission);
}
