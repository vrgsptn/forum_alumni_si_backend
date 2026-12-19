import { Router } from "express";
import {
  requireAnyPermission,
  requireAuth,
  requireVerifiedMember,
} from "../../middleware/auth";
import {
  createJobController,
  deleteJobController,
  getJobByIdController,
  listJobsController,
  updateJobController,
} from "./jobs.controller";

export const jobsRouter = Router();

jobsRouter.use(requireAuth, requireVerifiedMember);

jobsRouter.get("/", listJobsController);
jobsRouter.get("/:id", getJobByIdController);
jobsRouter.post(
  "/",
  requireAnyPermission("jobs.create", "content.manage"),
  createJobController
);
jobsRouter.patch("/:id", updateJobController);
jobsRouter.delete("/:id", deleteJobController);
