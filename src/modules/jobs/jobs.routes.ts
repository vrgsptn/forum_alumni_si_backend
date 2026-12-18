import { Router } from "express";
import { optionalAuth, requireAuth } from "../../middleware/auth";
import {
  createJobController,
  deleteJobController,
  listJobsController,
  updateJobController,
} from "./jobs.controller";

export const jobsRouter = Router();

jobsRouter.get("/", optionalAuth, listJobsController);
jobsRouter.post("/", requireAuth, createJobController);
jobsRouter.patch("/:id", requireAuth, updateJobController);
jobsRouter.delete("/:id", requireAuth, deleteJobController);
