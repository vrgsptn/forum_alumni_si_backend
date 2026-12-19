-- CreateEnum
CREATE TYPE "PermissionEffect" AS ENUM ('GRANT', 'REVOKE');

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "permission" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_permission_overrides" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "effect" "PermissionEffect" NOT NULL,
    "reason" TEXT,
    "grantedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_permission_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "role_permissions_role_idx" ON "role_permissions"("role");

-- CreateIndex
CREATE UNIQUE INDEX "role_permissions_role_permission_key" ON "role_permissions"("role", "permission");

-- CreateIndex
CREATE INDEX "user_permission_overrides_userId_idx" ON "user_permission_overrides"("userId");

-- CreateIndex
CREATE INDEX "user_permission_overrides_permission_effect_idx" ON "user_permission_overrides"("permission", "effect");

-- CreateIndex
CREATE UNIQUE INDEX "user_permission_overrides_userId_permission_key" ON "user_permission_overrides"("userId", "permission");

-- AddForeignKey
ALTER TABLE "user_permission_overrides" ADD CONSTRAINT "user_permission_overrides_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permission_overrides" ADD CONSTRAINT "user_permission_overrides_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed default role permissions for all 6 roles
INSERT INTO "role_permissions" ("id", "role", "permission")
SELECT gen_random_uuid()::text, v."role"::"Role", v."permission"
FROM (VALUES
  -- ALUMNI (4)
  ('ALUMNI', 'community.access'),
  ('ALUMNI', 'threads.create'),
  ('ALUMNI', 'jobs.create'),
  ('ALUMNI', 'events.create'),

  -- ADMIN_VERIFIKATOR (14)
  ('ADMIN_VERIFIKATOR', 'admin.access'),
  ('ADMIN_VERIFIKATOR', 'registrations.read'),
  ('ADMIN_VERIFIKATOR', 'registrations.review'),
  ('ADMIN_VERIFIKATOR', 'users.read'),
  ('ADMIN_VERIFIKATOR', 'requests.read'),
  ('ADMIN_VERIFIKATOR', 'requests.review'),
  ('ADMIN_VERIFIKATOR', 'reports.read'),
  ('ADMIN_VERIFIKATOR', 'registry.read'),
  ('ADMIN_VERIFIKATOR', 'registry.write'),
  ('ADMIN_VERIFIKATOR', 'analytics.read'),
  ('ADMIN_VERIFIKATOR', 'community.access'),
  ('ADMIN_VERIFIKATOR', 'threads.create'),
  ('ADMIN_VERIFIKATOR', 'jobs.create'),
  ('ADMIN_VERIFIKATOR', 'events.create'),

  -- ADMIN_OPERATOR (17)
  ('ADMIN_OPERATOR', 'admin.access'),
  ('ADMIN_OPERATOR', 'registrations.read'),
  ('ADMIN_OPERATOR', 'users.read'),
  ('ADMIN_OPERATOR', 'users.write'),
  ('ADMIN_OPERATOR', 'content.manage'),
  ('ADMIN_OPERATOR', 'requests.read'),
  ('ADMIN_OPERATOR', 'requests.review'),
  ('ADMIN_OPERATOR', 'reports.read'),
  ('ADMIN_OPERATOR', 'reports.manage'),
  ('ADMIN_OPERATOR', 'registry.read'),
  ('ADMIN_OPERATOR', 'registry.write'),
  ('ADMIN_OPERATOR', 'analytics.read'),
  ('ADMIN_OPERATOR', 'export.data'),
  ('ADMIN_OPERATOR', 'community.access'),
  ('ADMIN_OPERATOR', 'threads.create'),
  ('ADMIN_OPERATOR', 'jobs.create'),
  ('ADMIN_OPERATOR', 'events.create'),

  -- ADMIN_VIEWER (13)
  ('ADMIN_VIEWER', 'admin.access'),
  ('ADMIN_VIEWER', 'registrations.read'),
  ('ADMIN_VIEWER', 'users.read'),
  ('ADMIN_VIEWER', 'requests.read'),
  ('ADMIN_VIEWER', 'reports.read'),
  ('ADMIN_VIEWER', 'registry.read'),
  ('ADMIN_VIEWER', 'analytics.read'),
  ('ADMIN_VIEWER', 'export.data'),
  ('ADMIN_VIEWER', 'audit.read'),
  ('ADMIN_VIEWER', 'community.access'),
  ('ADMIN_VIEWER', 'threads.create'),
  ('ADMIN_VIEWER', 'jobs.create'),
  ('ADMIN_VIEWER', 'events.create'),

  -- SUPER_ADMIN (23)
  ('SUPER_ADMIN', 'admin.access'),
  ('SUPER_ADMIN', 'registrations.read'),
  ('SUPER_ADMIN', 'registrations.review'),
  ('SUPER_ADMIN', 'users.read'),
  ('SUPER_ADMIN', 'users.write'),
  ('SUPER_ADMIN', 'users.delete'),
  ('SUPER_ADMIN', 'users.role'),
  ('SUPER_ADMIN', 'admins.manage'),
  ('SUPER_ADMIN', 'permissions.manage'),
  ('SUPER_ADMIN', 'requests.read'),
  ('SUPER_ADMIN', 'requests.review'),
  ('SUPER_ADMIN', 'reports.read'),
  ('SUPER_ADMIN', 'reports.manage'),
  ('SUPER_ADMIN', 'content.manage'),
  ('SUPER_ADMIN', 'registry.read'),
  ('SUPER_ADMIN', 'registry.write'),
  ('SUPER_ADMIN', 'analytics.read'),
  ('SUPER_ADMIN', 'export.data'),
  ('SUPER_ADMIN', 'audit.read'),
  ('SUPER_ADMIN', 'community.access'),
  ('SUPER_ADMIN', 'threads.create'),
  ('SUPER_ADMIN', 'jobs.create'),
  ('SUPER_ADMIN', 'events.create'),

  -- ADMIN (23)
  ('ADMIN', 'admin.access'),
  ('ADMIN', 'registrations.read'),
  ('ADMIN', 'registrations.review'),
  ('ADMIN', 'users.read'),
  ('ADMIN', 'users.write'),
  ('ADMIN', 'users.delete'),
  ('ADMIN', 'users.role'),
  ('ADMIN', 'admins.manage'),
  ('ADMIN', 'permissions.manage'),
  ('ADMIN', 'requests.read'),
  ('ADMIN', 'requests.review'),
  ('ADMIN', 'reports.read'),
  ('ADMIN', 'reports.manage'),
  ('ADMIN', 'content.manage'),
  ('ADMIN', 'registry.read'),
  ('ADMIN', 'registry.write'),
  ('ADMIN', 'analytics.read'),
  ('ADMIN', 'export.data'),
  ('ADMIN', 'audit.read'),
  ('ADMIN', 'community.access'),
  ('ADMIN', 'threads.create'),
  ('ADMIN', 'jobs.create'),
  ('ADMIN', 'events.create')
) AS v("role", "permission")
ON CONFLICT ("role", "permission") DO NOTHING;
