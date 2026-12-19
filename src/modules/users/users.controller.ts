import fs from "node:fs";
import type { Request, Response } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { AppError, sendSuccess } from "../../utils/response";
import { sanitizeUser } from "../../utils/userSerializer";
import {
  changePasswordSchema,
  directoryQuerySchema,
  resubmitVerificationSchema,
  updatePrivacySchema,
  updateProfileSchema,
} from "./users.schema";
import {
  changeMyPassword,
  getMyRegistrationHistory,
  getPublicUserProfile,
  getUsersDirectory,
  resubmitMyVerification,
  updateMyPrivacy,
  updateMyProfile,
  uploadVerificationDocument,
} from "./users.service";

export async function getMeController(req: Request, res: Response) {
  return sendSuccess(res, 200, {
    data: {
      user: sanitizeUser(req.user!, {
        permissions: req.permissionList,
        rolePermissions: req.rolePermissions,
        permissionOverrides: req.permissionOverrides,
        overrideCount: req.permissionOverrides?.length ?? 0,
      }),
    },
  });
}

export async function updateMeController(req: Request, res: Response) {
  const parsed = updateProfileSchema.parse(req.body);
  const user = await updateMyProfile(req.user!.id, parsed);

  return sendSuccess(res, 200, {
    data: { user },
    message: "Profil berhasil diperbarui.",
  });
}

export async function updatePrivacyController(req: Request, res: Response) {
  const parsed = updatePrivacySchema.parse(req.body);
  const user = await updateMyPrivacy(req.user!.id, parsed);

  return sendSuccess(res, 200, {
    data: { user },
    message: "Pengaturan privasi direktori berhasil diperbarui.",
  });
}

export async function getRegistrationHistoryController(
  req: Request,
  res: Response
) {
  const items = await getMyRegistrationHistory(req.user!.id);

  return sendSuccess(res, 200, {
    data: items,
  });
}

export async function resubmitVerificationController(
  req: Request,
  res: Response
) {
  const filesMap = req.files as Record<string, Express.Multer.File[]> | undefined;
  const uploadedFile =
    req.file ||
    filesMap?.verificationDocument?.[0] ||
    filesMap?.document?.[0];

  try {
    const parsed = resubmitVerificationSchema.parse(req.body ?? {});
    const relativePath = uploadedFile
      ? `${env.UPLOAD_DIR}/${uploadedFile.filename}`
      : null;
    const user = await resubmitMyVerification(
      req.user!,
      parsed,
      relativePath,
      req.ip ?? null
    );

    return sendSuccess(res, 200, {
      data: { user },
      message: "Data dan dokumen verifikasi berhasil dikirim ulang untuk ditinjau.",
    });
  } catch (err) {
    if (uploadedFile) {
      await fs.promises.unlink(uploadedFile.path).catch(() => undefined);
    }
    throw err;
  }
}

export async function changePasswordController(req: Request, res: Response) {
  const parsed = changePasswordSchema.parse(req.body);
  await changeMyPassword(req.user!, req.sessionId, parsed);

  return sendSuccess(res, 200, {
    data: null,
    message: "Password berhasil diubah.",
  });
}

export async function uploadVerificationDocumentController(req: Request, res: Response) {
  const filesMap = req.files as Record<string, Express.Multer.File[]> | undefined;
  const uploadedFile =
    req.file ||
    filesMap?.verificationDocument?.[0] ||
    filesMap?.document?.[0];

  if (!uploadedFile) {
    throw new AppError(
      400,
      "FILE_REQUIRED",
      "Berkas dokumen verifikasi (KTM/ijazah) wajib diunggah."
    );
  }

  try {
    const relativePath = `${env.UPLOAD_DIR}/${uploadedFile.filename}`;
    const user = await uploadVerificationDocument(req.user!, relativePath);

    return sendSuccess(res, 200, {
      data: { user },
      message:
        "Dokumen verifikasi berhasil diunggah dan sedang menunggu peninjauan admin.",
    });
  } catch (err) {
    await fs.promises.unlink(uploadedFile.path).catch(() => undefined);
    throw err;
  }
}

export async function directoryController(req: Request, res: Response) {
  const query = directoryQuerySchema.parse(req.query);
  const result = await getUsersDirectory(query);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      facets: result.facets,
    },
    meta: result.meta,
  });
}

export async function publicUserController(req: Request, res: Response) {
  const { id } = z
    .object({ id: z.string().uuid("ID pengguna tidak valid.") })
    .parse(req.params);
  const profile = await getPublicUserProfile(id, req.user!, req.permissions);

  return sendSuccess(res, 200, { data: { user: profile } });
}
