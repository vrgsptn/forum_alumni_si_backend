import type { Request, Response } from "express";
import { Router } from "express";
import { prisma } from "../../config/db";
import { sendSuccess } from "../../utils/response";
import { serializeCategory } from "../../utils/serializers";

export const categoriesRouter = Router();

categoriesRouter.get("/", async (_req: Request, res: Response) => {
  const categories = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return sendSuccess(res, 200, {
    data: categories.map(serializeCategory),
  });
});
