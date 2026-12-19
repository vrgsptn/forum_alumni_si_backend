import type { PermissionEffect, User } from "@prisma/client";
import type { AppPermission } from "../config/permissions";

declare global {
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
      permissions?: Set<AppPermission>;
      permissionList?: AppPermission[];
      rolePermissions?: AppPermission[];
      permissionOverrides?: Array<{
        permission: string;
        effect: PermissionEffect;
        reason: string | null;
        updatedAt: Date;
      }>;
    }
  }
}

export {};
