import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { getParamId } from "../../utils/serializers";
import {
  createJobSchema,
  listJobsQuerySchema,
  updateJobSchema,
} from "./jobs.schema";
import { createJob, deleteJob, getJobById, listJobs, updateJob } from "./jobs.service";

export async function listJobsController(req: Request, res: Response) {
  const query = listJobsQuerySchema.parse(req.query);
  const result = await listJobs(query, req.user?.id);

  return sendSuccess(res, 200, {
    data: {
      items: result.items,
      meta: result.meta,
    },
    meta: result.meta,
  });
}

export async function getJobByIdController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const job = await getJobById(id, req.user!.id, req.permissions!);

  return sendSuccess(res, 200, {
    data: job,
  });
}

export async function createJobController(req: Request, res: Response) {
  const parsed = createJobSchema.parse(req.body);
  const job = await createJob(
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 201, {
    data: job,
    message:
      job.moderationStatus === "PENDING"
        ? "Lowongan kerja dikirim dan menunggu persetujuan admin."
        : "Lowongan kerja berhasil dibagikan.",
  });
}

export async function updateJobController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  const parsed = updateJobSchema.parse(req.body);
  const job = await updateJob(
    id,
    req.user!,
    req.permissions!,
    parsed,
    req.ip ?? null
  );

  return sendSuccess(res, 200, {
    data: job,
    message: "Lowongan kerja berhasil diperbarui.",
  });
}

export async function deleteJobController(req: Request, res: Response) {
  const id = getParamId(req.params.id);
  await deleteJob(id, req.user!, req.permissions!, req.ip ?? null);

  return sendSuccess(res, 200, {
    data: null,
    message: "Lowongan kerja berhasil dihapus.",
  });
}
