import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/response";
import { createUserReportSchema } from "./reports.schema";
import { createUserReport, listMyReports } from "./reports.service";

export async function createUserReportController(req: Request, res: Response) {
  const parsed = createUserReportSchema.parse(req.body);
  const created = await createUserReport(req.user!, parsed, req.ip ?? null);

  return sendSuccess(res, 201, {
    data: created,
    message: "Laporan atau masukan berhasil dikirim.",
  });
}

export async function listMyReportsController(req: Request, res: Response) {
  const items = await listMyReports(req.user!.id);

  return sendSuccess(res, 200, {
    data: items,
  });
}
