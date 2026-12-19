import { Router } from "express";
import {
  requireAnyAdmin,
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from "../../middleware/auth";
import {
  createAdminAccountController,
  createAdminUserController,
  createRegistryController,
  deleteAdminUserController,
  deleteRegistryController,
  exportUsersController,
  getAdminAnalyticsController,
  getAdminOverviewController,
  getAdminStatsController,
  getAdminUserDetailController,
  getEventParticipantsController,
  getRbacCatalogController,
  getRegistrationDetailController,
  getUserPermissionsController,
  getVerificationDocumentController,
  listAdminAccountsController,
  listAdminUsersController,
  listAuditLogsController,
  listChangeRequestsController,
  listModerationEventsController,
  listModerationJobsController,
  listModerationThreadsController,
  listRegistrationsController,
  listRegistryController,
  listReportsController,
  moderateEventController,
  moderateJobController,
  moderateThreadController,
  resetRolePermissionsController,
  reviewChangeRequestController,
  reviewReportController,
  reviewVerificationController,
  updateAdminUserController,
  updateRegistrationNoteController,
  updateRegistrationStatusController,
  updateRolePermissionsController,
  updateUserAccountStatusController,
  updateUserPermissionsController,
  updateUserRoleController,
} from "./admin.controller";

export const adminRouter = Router();

// Document endpoint permits registrations.read admin or the document owner
adminRouter.get(
  "/verifications/:userId/document",
  requireAuth,
  getVerificationDocumentController
);

// All remaining admin routes require authenticated admin user + granular permission
adminRouter.use(requireAuth, requireAnyAdmin);

adminRouter.get(
  "/stats",
  requirePermission("analytics.read"),
  getAdminStatsController
);
adminRouter.get(
  "/overview",
  requirePermission("analytics.read"),
  getAdminOverviewController
);
adminRouter.get(
  "/analytics",
  requirePermission("analytics.read"),
  getAdminAnalyticsController
);
adminRouter.get(
  "/audit-logs",
  requirePermission("audit.read"),
  listAuditLogsController
);

// Registration 5-status review workflow
adminRouter.get(
  "/registrations",
  requirePermission("registrations.read"),
  listRegistrationsController
);
adminRouter.get(
  "/registrations/:userId",
  requirePermission("registrations.read"),
  getRegistrationDetailController
);
adminRouter.post(
  "/registrations/:userId/status",
  requirePermission("registrations.review"),
  updateRegistrationStatusController
);
adminRouter.patch(
  "/registrations/:userId/note",
  requirePermission("registrations.review"),
  updateRegistrationNoteController
);
adminRouter.post(
  "/verifications/:userId/review",
  requirePermission("registrations.review"),
  reviewVerificationController
);

// User management & RBAC
adminRouter.get(
  "/users",
  requirePermission("users.read"),
  listAdminUsersController
);
adminRouter.get(
  "/users/:id/detail",
  requirePermission("users.read"),
  getAdminUserDetailController
);
adminRouter.post(
  "/users",
  requirePermission("users.write"),
  createAdminUserController
);
adminRouter.patch(
  "/users/:id",
  requirePermission("users.write"),
  updateAdminUserController
);
adminRouter.patch(
  "/users/:id/account-status",
  requirePermission("users.write"),
  updateUserAccountStatusController
);
adminRouter.patch(
  "/users/:id/role",
  requirePermission("users.role"),
  updateUserRoleController
);
adminRouter.delete(
  "/users/:id",
  requirePermission("users.delete"),
  deleteAdminUserController
);

// RBAC catalog, role permissions, and per-user permission overrides
adminRouter.get(
  "/rbac/catalog",
  requireAnyPermission("permissions.manage", "users.role", "admins.manage", "users.read"),
  getRbacCatalogController
);
adminRouter.put(
  "/rbac/roles/:role/permissions",
  requirePermission("permissions.manage"),
  updateRolePermissionsController
);
adminRouter.post(
  "/rbac/roles/:role/reset",
  requirePermission("permissions.manage"),
  resetRolePermissionsController
);
adminRouter.get(
  "/users/:id/permissions",
  requireAnyPermission("permissions.manage", "users.role", "users.read"),
  getUserPermissionsController
);
adminRouter.put(
  "/users/:id/permissions",
  requirePermission("permissions.manage"),
  updateUserPermissionsController
);

// Admin accounts management
adminRouter.get(
  "/admins",
  requirePermission("admins.manage"),
  listAdminAccountsController
);
adminRouter.post(
  "/admins",
  requirePermission("admins.manage"),
  createAdminAccountController
);

// Profile & academic correction change requests
adminRouter.get(
  "/change-requests",
  requirePermission("requests.read"),
  listChangeRequestsController
);
adminRouter.post(
  "/change-requests/:id/review",
  requirePermission("requests.review"),
  reviewChangeRequestController
);

// Content moderation & event participants
adminRouter.get(
  "/moderation/jobs",
  requirePermission("content.manage"),
  listModerationJobsController
);
adminRouter.post(
  "/moderation/jobs/:id",
  requirePermission("content.manage"),
  moderateJobController
);
adminRouter.get(
  "/moderation/threads",
  requirePermission("content.manage"),
  listModerationThreadsController
);
adminRouter.post(
  "/moderation/threads/:id",
  requirePermission("content.manage"),
  moderateThreadController
);
adminRouter.get(
  "/moderation/events",
  requirePermission("content.manage"),
  listModerationEventsController
);
adminRouter.post(
  "/moderation/events/:id",
  requirePermission("content.manage"),
  moderateEventController
);
adminRouter.get("/events/:id/participants", getEventParticipantsController);

// User reports / feedback
adminRouter.get(
  "/reports",
  requirePermission("reports.read"),
  listReportsController
);
adminRouter.post(
  "/reports/:id/review",
  requirePermission("reports.manage"),
  reviewReportController
);

// Academic registry & export
adminRouter.get(
  "/registry",
  requirePermission("registry.read"),
  listRegistryController
);
adminRouter.post(
  "/registry",
  requirePermission("registry.write"),
  createRegistryController
);
adminRouter.delete(
  "/registry/:id",
  requirePermission("registry.write"),
  deleteRegistryController
);
adminRouter.get(
  "/export/users",
  requirePermission("export.data"),
  exportUsersController
);
