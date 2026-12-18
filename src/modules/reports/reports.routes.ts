import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import {
  createUserReportController,
  listMyReportsController,
} from "./reports.controller";

export const reportsRouter = Router();

reportsRouter.use(requireAuth);

reportsRouter.post("/", createUserReportController);
reportsRouter.get("/me", listMyReportsController);
