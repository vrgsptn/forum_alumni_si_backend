import { Router } from "express";
import {
  requireAnyPermission,
  requireAuth,
  requireVerifiedMember,
} from "../../middleware/auth";
import {
  createThreadController,
  createThreadReplyController,
  deleteThreadController,
  deleteThreadReplyController,
  getThreadByIdController,
  listThreadsController,
  toggleThreadBookmarkController,
  toggleThreadSupportController,
  updateThreadController,
} from "./threads.controller";

export const threadsRouter = Router();

threadsRouter.use(requireAuth, requireVerifiedMember);

threadsRouter.get("/", listThreadsController);
threadsRouter.get("/:id", getThreadByIdController);
threadsRouter.post(
  "/",
  requireAnyPermission("threads.create", "content.manage"),
  createThreadController
);
threadsRouter.patch("/:id", updateThreadController);
threadsRouter.delete("/:id", deleteThreadController);
threadsRouter.post(
  "/:id/replies",
  requireAnyPermission("threads.create", "content.manage"),
  createThreadReplyController
);
threadsRouter.delete("/:threadId/replies/:replyId", deleteThreadReplyController);
threadsRouter.post("/:id/support", toggleThreadSupportController);
threadsRouter.post("/:id/bookmark", toggleThreadBookmarkController);
