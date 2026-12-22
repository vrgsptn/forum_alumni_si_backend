import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { env } from "../config/env";
import { AppError } from "../utils/response";

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

const ALLOWED_IMAGE_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const uploadDir = path.resolve(process.cwd(), env.UPLOAD_DIR);
const avatarDir = path.resolve(uploadDir, "avatars");
const bannerDir = path.resolve(uploadDir, "banners");

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext =
      ALLOWED_MIME_TO_EXT[file.mimetype] ||
      path.extname(file.originalname).toLowerCase() ||
      ".bin";
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

function createImageStorage(targetDir: string) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(targetDir, { recursive: true });
      cb(null, targetDir);
    },
    filename: (_req, file, cb) => {
      const ext = ALLOWED_IMAGE_MIME_TO_EXT[file.mimetype] || ".jpg";
      cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
    },
  });
}

function imageFileFilter(
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) {
  if (!ALLOWED_IMAGE_MIME_TO_EXT[file.mimetype]) {
    return cb(
      new AppError(
        400,
        "INVALID_FILE_TYPE",
        "Format gambar harus JPG, PNG, atau WEBP."
      )
    );
  }
  cb(null, true);
}

export const verificationUpload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
      return cb(
        new AppError(
          400,
          "INVALID_FILE_TYPE",
          "Format dokumen verifikasi harus JPG, PNG, WEBP, atau PDF."
        )
      );
    }
    cb(null, true);
  },
});

export const avatarUpload = multer({
  storage: createImageStorage(avatarDir),
  limits: {
    fileSize: 3 * 1024 * 1024,
  },
  fileFilter: imageFileFilter,
});

export const bannerUpload = multer({
  storage: createImageStorage(bannerDir),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
  fileFilter: imageFileFilter,
});
