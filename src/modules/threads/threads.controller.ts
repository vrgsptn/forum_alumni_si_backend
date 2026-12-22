import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { getParamId } from "../../utils/serializers";
import {
  createReplySchema,
  createThreadSchema,
  listRepliesQuerySchema,
  listThreadsQuerySchema,
  updateReplySchema,
  updateThreadSchema,
} from "./threads.schema";
import {
  createThread,
  createThreadReply,
  deleteThread,
  deleteThreadReply,
  getThreadById,
  listThreadReplies,
  listThreads,
  toggleThreadBookmark,
  toggleThreadReplyLike,
  toggleThreadSupport,
  updateThread,
  updateThreadReply,
} from "./threads.service";

export async function listThreadsController(req: Request, res: Response) {
  const query = listThreadsQuerySchema.parse(req.query);
  const result = await listThreads(query, req.user?.id);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function getThreadByIdController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const thread = await getThreadById(id, req.user?.id, req.permissions);

  return sendSuccess(res, 200, {
    data: thread,
  });
}

export async function createThreadController(req: Request, res: Response) {
  const parsed = createThreadSchema.parse(req.body);
  const thread = await createThread(req.user!, req.permissions!, parsed);

  return sendSuccess(res, 201, {
    data: thread,
    message:
      thread.moderationStatus === "PENDING"
        ? "Utas diskusi dikirim dan menunggu persetujuan admin."
        : "Utas diskusi berhasil dipublikasikan.",
  });
}

export async function updateThreadController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = updateThreadSchema.parse(req.body);
  const thread = await updateThread(
    id,
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: thread,
    message: "Utas diskusi berhasil diperbarui.",
  });
}

export async function deleteThreadController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteThread(id, req.user!, req.permissions!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: null,
    message: "Utas diskusi berhasil dihapus.",
  });
}

export async function listThreadRepliesController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const query = listRepliesQuerySchema.parse(req.query);
  const result = await listThreadReplies(id, query, req.user!, req.permissions!);

  return sendSuccess(res, 200, {
    data: result,
  });
}

export async function createThreadReplyController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = createReplySchema.parse(req.body);
  const reply = await createThreadReply(
    id,
    req.user!,
    req.permissions!,
    parsed
  );

  return sendSuccess(res, 201, {
    data: reply,
    message: "Balasan berhasil dikirim.",
  });
}

export async function updateThreadReplyController(req: Request, res: Response) {
  const threadId = getParamId(req.params.threadId);
  const replyId = getParamId(req.params.replyId);
  const parsed = updateReplySchema.parse(req.body);
  const reply = await updateThreadReply(
    threadId,
    replyId,
    req.user!,
    req.permissions!,
    parsed
  );

  return sendSuccess(res, 200, {
    data: reply,
    message: "Balasan berhasil diperbarui.",
  });
}

export async function toggleThreadReplyLikeController(
  req: Request,
  res: Response
) {
  const threadId = getParamId(req.params.threadId);
  const replyId = getParamId(req.params.replyId);
  const result = await toggleThreadReplyLike(
    threadId,
    replyId,
    req.user!,
    req.permissions!
  );

  return sendSuccess(res, 200, {
    data: result,
  });
}

export async function deleteThreadReplyController(req: Request, res: Response) {
  const threadId = getParamId(req.params.threadId);
  const replyId = getParamId(req.params.replyId);
  await deleteThreadReply(
    threadId,
    replyId,
    req.user!,
    req.permissions!,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: null,
    message: "Balasan berhasil dihapus.",
  });
}

export async function toggleThreadSupportController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const result = await toggleThreadSupport(id, req.user!.id, req.permissions);

  return sendSuccess(res, 200, {
    data: result,
  });
}

export async function toggleThreadBookmarkController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const result = await toggleThreadBookmark(id, req.user!.id, req.permissions);

  return sendSuccess(res, 200, {
    data: result,
  });
}
