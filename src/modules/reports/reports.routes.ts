import { Router } from "express";
import { requireAuth, requireVerifiedMember } from "../../middleware/auth";
import {
  createUserReportController,
  listMyReportsController,
} from "./reports.controller";

export const reportsRouter = Router();

reportsRouter.use(requireAuth, requireVerifiedMember);

reportsRouter.post("/", createUserReportController);
reportsRouter.get("/me", listMyReportsController);
