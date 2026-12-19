import { Router } from "express";
import {
  requireAnyPermission,
  requireAuth,
  requireVerifiedMember,
} from "../../middleware/auth";
import {
  createCommentController,
  deleteCommentController,
  listCommentsController,
  toggleCommentLikeController,
  updateCommentController,
} from "./comments.controller";

export const commentsRouter = Router();

commentsRouter.use(requireAuth, requireVerifiedMember);

commentsRouter.get("/", listCommentsController);
commentsRouter.post(
  "/",
  requireAnyPermission("threads.create", "content.manage"),
  createCommentController
);
commentsRouter.patch("/:id", updateCommentController);
commentsRouter.delete("/:id", deleteCommentController);
commentsRouter.post("/:id/like", toggleCommentLikeController);
