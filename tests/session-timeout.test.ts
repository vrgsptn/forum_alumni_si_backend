import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import { env } from "../src/config/env";
import { sha256 } from "../src/utils/crypto";

function extractRefreshToken(cookies: string[] | string | undefined): string {
  const list = Array.isArray(cookies) ? cookies : cookies ? [cookies] : [];
  for (const cookie of list) {
    const match = cookie.match(
      new RegExp(`(?:^|;\\s*)${env.REFRESH_COOKIE_NAME}=([^;]+)`)
    );
    if (match?.[1]) {
      return match[1];
    }
  }
  throw new Error("Refresh cookie not found in response.");
}

describe("Idle Session Timeout & Keep-Alive", () => {
  const createdTokenHashes: string[] = [];

  afterAll(async () => {
    if (createdTokenHashes.length > 0) {
      await prisma.session.deleteMany({
        where: { tokenHash: { in: createdTokenHashes } },
      });
    }
    await prisma.$disconnect();
  });

  async function loginAs(
    endpoint: "/api/auth/login" | "/api/auth/admin-login",
    identifier: string,
    password: string
  ) {
    const agent = request.agent(app);
    const res = await agent.post(endpoint).send({
      identifier,
      password,
      rememberMe: false,
    });
    expect(res.status).toBe(200);
    const token = extractRefreshToken(res.headers["set-cookie"]);
    const tokenHash = sha256(token);
    createdTokenHashes.push(tokenHash);
    return { agent, res, tokenHash };
  }

  it("returns 30m idleTimeoutMs for alumni and 15m for admin on login and /me", async () => {
    const alumni = await loginAs(
      "/api/auth/login",
      "raka.pradipta@widyatama.ac.id",
      "Widyatama#2026"
    );
    expect(alumni.res.body.data.session.idleTimeoutMs).toBe(30 * 60 * 1000);

    const alumniMe = await alumni.agent.get("/api/auth/me");
    expect(alumniMe.status).toBe(200);
    expect(alumniMe.body.data.session.idleTimeoutMs).toBe(30 * 60 * 1000);
    expect(alumniMe.body.data.session.idleExpiresAt).toBeTruthy();

    const admin = await loginAs(
      "/api/auth/admin-login",
      "admin.si@widyatama.ac.id",
      "AdminWidyatama#2026"
    );
    expect(admin.res.body.data.session.idleTimeoutMs).toBe(15 * 60 * 1000);

    const adminMe = await admin.agent.get("/api/auth/me");
    expect(adminMe.status).toBe(200);
    expect(adminMe.body.data.session.idleTimeoutMs).toBe(15 * 60 * 1000);
  });

  it("POST /api/auth/keep-alive refreshes lastActivityAt and returns updated session", async () => {
    const alumni = await loginAs(
      "/api/auth/login",
      "raka.pradipta@widyatama.ac.id",
      "Widyatama#2026"
    );

    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    await prisma.session.update({
      where: { tokenHash: alumni.tokenHash },
      data: { lastActivityAt: tenMinutesAgo },
    });

    const keepAliveRes = await alumni.agent.post("/api/auth/keep-alive");
    expect(keepAliveRes.status).toBe(200);
    expect(keepAliveRes.body.data.session.idleTimeoutMs).toBe(30 * 60 * 1000);

    const updatedSession = await prisma.session.findUnique({
      where: { tokenHash: alumni.tokenHash },
    });
    expect(updatedSession).not.toBeNull();
    expect(updatedSession!.lastActivityAt.getTime()).toBeGreaterThan(
      tenMinutesAgo.getTime() + 5 * 60 * 1000
    );
  });

  it("expires alumni session after 31 minutes of inactivity and deletes it from DB", async () => {
    const alumni = await loginAs(
      "/api/auth/login",
      "raka.pradipta@widyatama.ac.id",
      "Widyatama#2026"
    );

    await prisma.session.update({
      where: { tokenHash: alumni.tokenHash },
      data: { lastActivityAt: new Date(Date.now() - 31 * 60 * 1000) },
    });

    const meRes = await alumni.agent.get("/api/auth/me");
    expect(meRes.status).toBe(401);
    expect(meRes.body.error.code).toBe("SESSION_IDLE_TIMEOUT");

    const dbSession = await prisma.session.findUnique({
      where: { tokenHash: alumni.tokenHash },
    });
    expect(dbSession).toBeNull();
  });

  it("expires admin session after 16 minutes while alumni session stays active at 16 minutes", async () => {
    const sixteenMinutesAgo = new Date(Date.now() - 16 * 60 * 1000);

    const alumni = await loginAs(
      "/api/auth/login",
      "raka.pradipta@widyatama.ac.id",
      "Widyatama#2026"
    );
    const admin = await loginAs(
      "/api/auth/admin-login",
      "admin.si@widyatama.ac.id",
      "AdminWidyatama#2026"
    );

    await prisma.session.updateMany({
      where: { tokenHash: { in: [alumni.tokenHash, admin.tokenHash] } },
      data: { lastActivityAt: sixteenMinutesAgo },
    });

    const adminMe = await admin.agent.get("/api/auth/me");
    expect(adminMe.status).toBe(401);
    expect(adminMe.body.error.code).toBe("SESSION_IDLE_TIMEOUT");

    const alumniMe = await alumni.agent.get("/api/auth/me");
    expect(alumniMe.status).toBe(200);
    expect(alumniMe.body.data.user.email).toBe("raka.pradipta@widyatama.ac.id");
  });
});
