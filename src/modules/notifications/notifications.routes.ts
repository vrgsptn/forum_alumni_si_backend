import type { Request, Response } from "express";
import { Router } from "express";
import { prisma } from "../../config/db";
import { requireAuth } from "../../middleware/auth";
import { AppError, sendSuccess } from "../../utils/response";
import { getParamId, serializeNotification } from "../../utils/serializers";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get("/", async (req: Request, res: Response) => {
  const userId = req.user!.id;

  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.notification.count({
      where: { userId, isRead: false },
    }),
  ]);

  return sendSuccess(res, 200, {
    data: {
      items: items.map(serializeNotification),
      unreadCount,
    },
  });
});

notificationsRouter.patch("/read-all", async (req: Request, res: Response) => {
  const result = await prisma.notification.updateMany({
    where: { userId: req.user!.id, isRead: false },
    data: { isRead: true },
  });

  return sendSuccess(res, 200, {
    data: { updatedCount: result.count },
    message: "Semua notifikasi ditandai telah dibaca.",
  });
});

notificationsRouter.patch("/:id/read", async (req: Request, res: Response) => {
  const id = getParamId(req.params.id);

  const notification = await prisma.notification.findUnique({
    where: { id },
  });

  if (!notification) {
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notifikasi tidak ditemukan.");
  }

  if (notification.userId !== req.user!.id) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Anda tidak memiliki izin untuk mengakses notifikasi ini."
    );
  }

  const updated = notification.isRead
    ? notification
    : await prisma.notification.update({
        where: { id },
        data: { isRead: true },
      });

  return sendSuccess(res, 200, {
    data: serializeNotification(updated),
  });
});
