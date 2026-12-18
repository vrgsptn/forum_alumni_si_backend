import { Router } from "express";
import { requireAuth } from "../../middleware/auth";
import {
  createChangeRequestController,
  listMyChangeRequestsController,
} from "./requests.controller";

export const requestsRouter = Router();

requestsRouter.use(requireAuth);

requestsRouter.post("/", createChangeRequestController);
requestsRouter.get("/me", listMyChangeRequestsController);
