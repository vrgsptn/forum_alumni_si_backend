import fs from "node:fs";
import type { Request, Response } from "express";
import { VerificationStatus } from "@prisma/client";
import { AppError, sendSuccess } from "../../utils/response";
import { getParamId } from "../../utils/serializers";
import {
  getEventParticipants,
  getRegistrationDetail,
  listAdminChangeRequests,
  listAdminReports,
  listModerationEvents,
  listModerationJobs,
  listModerationThreads,
  listRegistrations,
  moderateEvent,
  moderateJobPosting,
  moderateThread,
  reviewChangeRequest,
  reviewUserReport,
  updateRegistrationInternalNote,
  updateRegistrationStatus,
} from "./admin.governance.service";
import {
  getRbacCatalog,
  getUserPermissionsDetail,
  resetRolePermissions,
  updateRolePermissions,
  updateUserPermissionOverrides,
} from "./admin.rbac.service";
import {
  adminChangeRequestsQuerySchema,
  adminCreateUserSchema,
  adminRegistrationsQuerySchema,
  adminReportsQuerySchema,
  adminUpdateUserSchema,
  adminUsersQuerySchema,
  auditLogsQuerySchema,
  createAdminAccountSchema,
  createRegistrySchema,
  exportUsersQuerySchema,
  moderateJobSchema,
  moderationJobsQuerySchema,
  periodQuerySchema,
  registryQuerySchema,
  reviewChangeRequestSchema,
  reviewReportSchema,
  reviewVerificationSchema,
  updateAccountStatusSchema,
  updateRegistrationNoteSchema,
  updateRegistrationStatusSchema,
  updateRolePermissionsSchema,
  updateUserPermissionsSchema,
  updateUserRoleSchema,
} from "./admin.schema";
import {
  createAdminAccount,
  createAdminUser,
  createRegistryEntry,
  deleteAdminUser,
  deleteRegistryEntry,
  exportUsersData,
  getAdminAnalytics,
  getAdminOverview,
  getAdminStats,
  getAdminUserDetail,
  listAdminAccounts,
  listAdminUsers,
  listAuditLogs,
  listRegistry,
  resolveVerificationDocument,
  updateAdminUser,
  updateUserAccountStatus,
  updateUserRole,
} from "./admin.service";

export async function getAdminStatsController(_req: Request, res: Response) {
  const stats = await getAdminStats();
  return sendSuccess(res, 200, {
    data: stats,
  });
}

export async function getAdminOverviewController(req: Request, res: Response) {
  const query = periodQuerySchema.parse(req.query);
  const overview = await getAdminOverview(query.period);
  return sendSuccess(res, 200, {
    data: overview,
  });
}

export async function getAdminAnalyticsController(req: Request, res: Response) {
  const query = periodQuerySchema.parse(req.query);
  const analytics = await getAdminAnalytics(query.period);
  return sendSuccess(res, 200, {
    data: analytics,
  });
}

export async function listAuditLogsController(req: Request, res: Response) {
  const query = auditLogsQuerySchema.parse(req.query);
  const result = await listAuditLogs(query);
  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function listRegistrationsController(req: Request, res: Response) {
  const query = adminRegistrationsQuerySchema.parse(req.query);
  const result = await listRegistrations(query);
  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function getRegistrationDetailController(
  req: Request,
  res: Response
) {
  const userId = getParamId(req.params.userId);
  const detail = await getRegistrationDetail(userId);
  return sendSuccess(res, 200, {
    data: detail,
  });
}

export async function updateRegistrationStatusController(
  req: Request,
  res: Response
) {
  const userId = getParamId(req.params.userId);
  const parsed = updateRegistrationStatusSchema.parse(req.body);
  const user = await updateRegistrationStatus(
    userId,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: { user },
    message: `Status verifikasi diperbarui menjadi ${parsed.status}.`,
  });
}

export async function updateRegistrationNoteController(
  req: Request,
  res: Response
) {
  const userId = getParamId(req.params.userId);
  const parsed = updateRegistrationNoteSchema.parse(req.body);
  const user = await updateRegistrationInternalNote(
    userId,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: { user },
    message: "Catatan internal admin berhasil diperbarui.",
  });
}

export async function reviewVerificationController(req: Request, res: Response) {
  const userId = getParamId(req.params.userId);
  const parsed = reviewVerificationSchema.parse(req.body);
  const isApprove = parsed.decision === "APPROVE";

  const user = await updateRegistrationStatus(
    userId,
    req.user!,
    {
      status: isApprove
        ? VerificationStatus.APPROVED
        : VerificationStatus.REJECTED,
      reason: isApprove
        ? (parsed.note ?? null)
        : (parsed.note ??
          "Dokumen verifikasi ditolak. Silakan unggah ulang dokumen yang jelas."),
      internalNote: undefined,
    },
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: { user },
    message: isApprove
      ? "Verifikasi akun disetujui."
      : "Verifikasi akun ditolak.",
  });
}

export async function listAdminUsersController(req: Request, res: Response) {
  const query = adminUsersQuerySchema.parse(req.query);
  const result = await listAdminUsers(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function getAdminUserDetailController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const detail = await getAdminUserDetail(id);
  return sendSuccess(res, 200, {
    data: detail,
  });
}

export async function createAdminUserController(req: Request, res: Response) {
  const parsed = adminCreateUserSchema.parse(req.body);
  const user = await createAdminUser(
    parsed,
    req.user!,
    req.permissions!,
    req.ip ?? null
  );

  return sendSuccess(res, 201, {
    data: { user },
    message: "Pengguna baru berhasil ditambahkan.",
  });
}

export async function updateAdminUserController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = adminUpdateUserSchema.parse(req.body);
  const user = await updateAdminUser(
    id,
    parsed,
    req.user!,
    req.permissions!,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: { user },
    message: "Data pengguna berhasil diperbarui.",
  });
}

export async function updateUserAccountStatusController(
  req: Request,
  res: Response
) {
  const id = getParamId(req.params.id);
  const parsed = updateAccountStatusSchema.parse(req.body);
  const user = await updateUserAccountStatus(
    id,
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: { user },
    message: `Status akun berhasil diubah menjadi ${parsed.accountStatus}.`,
  });
}

export async function updateUserRoleController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = updateUserRoleSchema.parse(req.body);
  const user = await updateUserRole(
    id,
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: { user },
    message: `Peran pengguna berhasil diubah menjadi ${parsed.role}.`,
  });
}

export async function deleteAdminUserController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteAdminUser(id, req.user!, req.permissions!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: null,
    message: "Pengguna berhasil dihapus.",
  });
}

export async function listAdminAccountsController(_req: Request, res: Response) {
  const items = await listAdminAccounts();
  return sendSuccess(res, 200, {
    data: items,
  });
}

export async function createAdminAccountController(req: Request, res: Response) {
  const parsed = createAdminAccountSchema.parse(req.body);
  const user = await createAdminAccount(parsed, req.user!, req.ip ?? null);

  return sendSuccess(res, 201, {
    data: { user },
    message: "Akun administrator baru berhasil dibuat.",
  });
}

export async function getVerificationDocumentController(
  req: Request,
  res: Response
) {
  const userId = getParamId(req.params.userId);
  const doc = await resolveVerificationDocument(
    userId,
    req.user!,
    req.permissions!
  );

  res.setHeader("Content-Type", doc.contentType);
  res.setHeader("Content-Disposition", `inline; filename="${doc.filename}"`);
  fs.createReadStream(doc.filePath).pipe(res);
}

export async function getRbacCatalogController(_req: Request, res: Response) {
  const catalog = await getRbacCatalog();
  return sendSuccess(res, 200, {
    data: catalog,
  });
}

export async function updateRolePermissionsController(
  req: Request,
  res: Response
) {
  const role = getParamId(req.params.role);
  const parsed = updateRolePermissionsSchema.parse(req.body);
  const result = await updateRolePermissions(
    role,
    parsed,
    req.user!,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: result,
    message: `Hak akses role ${role} berhasil diperbarui.`,
  });
}

export async function resetRolePermissionsController(
  req: Request,
  res: Response
) {
  const role = getParamId(req.params.role);
  const result = await resetRolePermissions(role, req.user!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: result,
    message: `Hak akses role ${role} berhasil direset ke default.`,
  });
}

export async function getUserPermissionsController(
  req: Request,
  res: Response
) {
  const id = getParamId(req.params.id);
  const detail = await getUserPermissionsDetail(id);

  return sendSuccess(res, 200, {
    data: detail,
  });
}

export async function updateUserPermissionsController(
  req: Request,
  res: Response
) {
  const id = getParamId(req.params.id);
  const parsed = updateUserPermissionsSchema.parse(req.body);
  const result = await updateUserPermissionOverrides(
    id,
    parsed,
    req.user!,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: result,
    message: "Penyesuaian izin pengguna berhasil disimpan.",
  });
}

export async function listChangeRequestsController(req: Request, res: Response) {
  const query = adminChangeRequestsQuerySchema.parse(req.query);
  const result = await listAdminChangeRequests(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function reviewChangeRequestController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = reviewChangeRequestSchema.parse(req.body);
  const updated = await reviewChangeRequest(
    id,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: updated,
    message: `Pengajuan perubahan data berhasil diputuskan (${parsed.decision}).`,
  });
}

export async function listModerationJobsController(req: Request, res: Response) {
  const query = moderationJobsQuerySchema.parse(req.query);
  const result = await listModerationJobs(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function moderateJobController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = moderateJobSchema.parse(req.body);
  const updated = await moderateJobPosting(
    id,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: updated,
    message: `Status moderasi lowongan diperbarui menjadi ${parsed.moderationStatus}.`,
  });
}

export async function listModerationThreadsController(
  req: Request,
  res: Response
) {
  const query = moderationJobsQuerySchema.parse(req.query);
  const result = await listModerationThreads(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function moderateThreadController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = moderateJobSchema.parse(req.body);
  const updated = await moderateThread(
    id,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: updated,
    message: `Status moderasi utas diperbarui menjadi ${parsed.moderationStatus}.`,
  });
}

export async function listModerationEventsController(
  req: Request,
  res: Response
) {
  const query = moderationJobsQuerySchema.parse(req.query);
  const result = await listModerationEvents(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function moderateEventController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = moderateJobSchema.parse(req.body);
  const updated = await moderateEvent(
    id,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: updated,
    message: `Status moderasi kegiatan diperbarui menjadi ${parsed.moderationStatus}.`,
  });
}

export async function getEventParticipantsController(
  req: Request,
  res: Response
) {
  if (
    !req.permissions!.has("content.manage") &&
    !req.permissions!.has("analytics.read")
  ) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk melihat daftar peserta acara."
    );
  }
  const id = getParamId(req.params.id);
  const result = await getEventParticipants(id, req.user!.id);

  return sendSuccess(res, 200, {
    data: result,
  });
}

export async function listReportsController(req: Request, res: Response) {
  const query = adminReportsQuerySchema.parse(req.query);
  const result = await listAdminReports(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function reviewReportController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = reviewReportSchema.parse(req.body);
  const updated = await reviewUserReport(
    id,
    req.user!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: updated,
    message: `Status laporan diperbarui menjadi ${parsed.status}.`,
  });
}

export async function listRegistryController(req: Request, res: Response) {
  const query = registryQuerySchema.parse(req.query);
  const result = await listRegistry(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function createRegistryController(req: Request, res: Response) {
  const parsed = createRegistrySchema.parse(req.body);
  const entry = await createRegistryEntry(parsed, req.user!, req.ip ?? null);

  return sendSuccess(res, 201, {
    data: entry,
    message: "Data induk akademik berhasil ditambahkan.",
  });
}

export async function deleteRegistryController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteRegistryEntry(id, req.user!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: null,
    message: "Data induk akademik berhasil dihapus.",
  });
}

export async function exportUsersController(req: Request, res: Response) {
  const query = exportUsersQuerySchema.parse(req.query);
  const exported = await exportUsersData(query, req.user!, req.ip ?? null);

  res.setHeader("Content-Type", exported.contentType);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${exported.filename}"`
  );
  return res.status(200).send(exported.body);
}
