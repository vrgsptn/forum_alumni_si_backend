import type { Prisma, PrismaClient, User } from "@prisma/client";
import { prisma } from "../config/db";

type PrismaExecutor = PrismaClient | Prisma.TransactionClient;

export interface RecordAuditLogInput {
  actor?: Pick<User, "id" | "email" | "role"> | null;
  actorId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  summary: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

export async function recordAuditLog(
  input: RecordAuditLogInput,
  db: PrismaExecutor = prisma
) {
  const actorId = input.actor?.id ?? input.actorId ?? null;
  const actorEmail = input.actor?.email ?? input.actorEmail ?? null;
  const actorRole = input.actor?.role ?? input.actorRole ?? null;

  try {
    return await db.auditLog.create({
      data: {
        actorId,
        actorEmail,
        actorRole,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        summary: input.summary,
        ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    if (db !== prisma) {
      throw err;
    }
    console.error("Failed to record audit log:", err);
    return null;
  }
}
