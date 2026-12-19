import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { getParamId } from "../../utils/serializers";
import {
  createCommentSchema,
  listCommentsQuerySchema,
  updateCommentSchema,
} from "./comments.schema";
import {
  createComment,
  deleteComment,
  listComments,
  toggleCommentLike,
  updateComment,
} from "./comments.service";

export async function listCommentsController(req: Request, res: Response) {
  const query = listCommentsQuerySchema.parse(req.query);
  const result = await listComments(query, req.user!, req.permissions!);

  return sendSuccess(res, 200, {
    data: result,
  });
}

export async function createCommentController(req: Request, res: Response) {
  const parsed = createCommentSchema.parse(req.body);
  const comment = await createComment(req.user!, req.permissions!, parsed);

  return sendSuccess(res, 201, {
    data: comment,
    message: "Komentar berhasil dikirim.",
  });
}

export async function updateCommentController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = updateCommentSchema.parse(req.body);
  const comment = await updateComment(id, req.user!, req.permissions!, parsed);

  return sendSuccess(res, 200, {
    data: comment,
    message: "Komentar berhasil diperbarui.",
  });
}

export async function deleteCommentController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteComment(id, req.user!, req.permissions!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: null,
    message: "Komentar berhasil dihapus.",
  });
}

export async function toggleCommentLikeController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const result = await toggleCommentLike(id, req.user!, req.permissions!);

  return sendSuccess(res, 200, {
    data: result,
  });
}
