import { Router } from "express";
import { optionalAuth, requireAuth } from "../../middleware/auth";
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

threadsRouter.get("/", optionalAuth, listThreadsController);
threadsRouter.get("/:id", optionalAuth, getThreadByIdController);
threadsRouter.post("/", requireAuth, createThreadController);
threadsRouter.patch("/:id", requireAuth, updateThreadController);
threadsRouter.delete("/:id", requireAuth, deleteThreadController);
threadsRouter.post("/:id/replies", requireAuth, createThreadReplyController);
threadsRouter.delete(
  "/:threadId/replies/:replyId",
  requireAuth,
  deleteThreadReplyController
);
threadsRouter.post("/:id/support", requireAuth, toggleThreadSupportController);
threadsRouter.post("/:id/bookmark", requireAuth, toggleThreadBookmarkController);
