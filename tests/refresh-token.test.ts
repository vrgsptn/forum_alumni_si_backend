import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import { env } from "../src/config/env";
import { sha256 } from "../src/utils/crypto";
import { signAccessToken, verifyAccessToken } from "../src/utils/jwt";

function extractCookie(
  cookies: string[] | string | undefined,
  name: string
): string | null {
  const list = Array.isArray(cookies) ? cookies : cookies ? [cookies] : [];
  for (const cookie of list) {
    const match = cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
    if (match?.[1]) {
      return match[1];
    }
  }
  return null;
}

describe("Dual-Token Auth: HS256 Access Token, Rotating Refresh Token, Reuse Detection & Active Sessions", () => {
  const sessionIds: string[] = [];
  const auditActionsToClean: string[] = [];

  afterAll(async () => {
    if (sessionIds.length > 0) {
      await prisma.session.deleteMany({
        where: { id: { in: sessionIds } },
      });
    }
    if (auditActionsToClean.length > 0) {
      await prisma.auditLog.deleteMany({
        where: { action: { in: auditActionsToClean } },
      });
    }
    await prisma.$disconnect();
  });

  async function loginAlumni(userAgent = "VitestAgent/1.0") {
    const agent = request.agent(app);
    const res = await agent
      .post("/api/auth/login")
      .set("User-Agent", userAgent)
      .send({
        identifier: "raka.pradipta@widyatama.ac.id",
        password: "Widyatama#2026",
        rememberMe: false,
      });

    expect(res.status).toBe(200);
    const accessToken = extractCookie(
      res.headers["set-cookie"],
      env.SESSION_COOKIE_NAME
    );
    const refreshToken = extractCookie(
      res.headers["set-cookie"],
      env.REFRESH_COOKIE_NAME
    );
    expect(accessToken).toBeTruthy();
    expect(refreshToken).toBeTruthy();

    const verified = verifyAccessToken(accessToken!);
    expect(verified.status).toBe("valid");
    if (verified.status === "valid") {
      sessionIds.push(verified.payload.sid);
    }

    return {
      agent,
      res,
      accessToken: accessToken!,
      refreshToken: refreshToken!,
      sessionId: res.body.data.session.id as string,
      payload: verified.status === "valid" ? verified.payload : null,
    };
  }

  it("rotates both access and refresh tokens when access token expires", async () => {
    const login = await loginAlumni("Mozilla/5.0 Chrome/120.0 macOS");
    expect(login.payload).not.toBeNull();

    // Craft an expired HS256 access token for the same session & family
    const expiredAccess = signAccessToken(
      {
        sub: login.payload!.sub,
        sid: login.payload!.sid,
        fid: login.payload!.fid,
      },
      -60
    );
    // Force past exp even though signAccessToken clamps ttlSeconds >= 1
    const parts = expiredAccess.split(".");
    const decodedPayload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as { sub: string; sid: string; fid: string; jti: string; iat: number; exp: number };
    decodedPayload.exp = Math.floor(Date.now() / 1000) - 10;
    const crypto = await import("node:crypto");
    const newPayloadB64 = Buffer.from(JSON.stringify(decodedPayload)).toString(
      "base64url"
    );
    const sig = crypto
      .createHmac("sha256", env.JWT_ACCESS_SECRET)
      .update(`${parts[0]}.${newPayloadB64}`)
      .digest("base64url");
    const forgedExpiredAccess = `${parts[0]}.${newPayloadB64}.${sig}`;

    const expiredMeRes = await request(app)
      .get("/api/auth/me")
      .set(
        "Cookie",
        `${env.SESSION_COOKIE_NAME}=${forgedExpiredAccess}; ${env.REFRESH_COOKIE_NAME}=${login.refreshToken}`
      );
    expect(expiredMeRes.status).toBe(401);
    expect(expiredMeRes.body.error.code).toBe("ACCESS_TOKEN_EXPIRED");

    // Rotate via /api/auth/refresh
    const refreshRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `${env.REFRESH_COOKIE_NAME}=${login.refreshToken}`);
    expect(refreshRes.status).toBe(200);

    const nextAccess = extractCookie(
      refreshRes.headers["set-cookie"],
      env.SESSION_COOKIE_NAME
    );
    const nextRefresh = extractCookie(
      refreshRes.headers["set-cookie"],
      env.REFRESH_COOKIE_NAME
    );
    expect(nextAccess).toBeTruthy();
    expect(nextRefresh).toBeTruthy();
    expect(nextRefresh).not.toBe(login.refreshToken);

    const meRes = await request(app)
      .get("/api/auth/me")
      .set(
        "Cookie",
        `${env.SESSION_COOKIE_NAME}=${nextAccess}; ${env.REFRESH_COOKIE_NAME}=${nextRefresh}`
      );
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe("raka.pradipta@widyatama.ac.id");
  });

  it("detects refresh token reuse, kills entire token family, and records audit log", async () => {
    auditActionsToClean.push("REFRESH_TOKEN_REUSE_DETECTED");
    const login = await loginAlumni("Mozilla/5.0 ReuseTest");

    // First rotation (valid)
    const firstRefresh = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `${env.REFRESH_COOKIE_NAME}=${login.refreshToken}`);
    expect(firstRefresh.status).toBe(200);
    const secondAccess = extractCookie(
      firstRefresh.headers["set-cookie"],
      env.SESSION_COOKIE_NAME
    )!;
    const secondRefresh = extractCookie(
      firstRefresh.headers["set-cookie"],
      env.REFRESH_COOKIE_NAME
    )!;

    // Replay the already-revoked initial refresh token
    const reuseRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `${env.REFRESH_COOKIE_NAME}=${login.refreshToken}`);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe("TOKEN_REUSE_DETECTED");

    // Even the newly rotated access & refresh tokens are now revoked
    const meAfterReuse = await request(app)
      .get("/api/auth/me")
      .set(
        "Cookie",
        `${env.SESSION_COOKIE_NAME}=${secondAccess}; ${env.REFRESH_COOKIE_NAME}=${secondRefresh}`
      );
    expect(meAfterReuse.status).toBe(401);

    const dbSession = await prisma.session.findUnique({
      where: { id: login.sessionId },
    });
    expect(dbSession).toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: {
        action: "REFRESH_TOKEN_REUSE_DETECTED",
        targetId: login.payload!.sub,
      },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).not.toBeNull();
  });

  it("enforces idle timeout on POST /api/auth/refresh", async () => {
    const login = await loginAlumni("Mozilla/5.0 IdleRefreshTest");

    await prisma.session.update({
      where: { id: login.sessionId },
      data: { lastActivityAt: new Date(Date.now() - 31 * 60 * 1000) },
    });

    const refreshRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", `${env.REFRESH_COOKIE_NAME}=${login.refreshToken}`);
    expect(refreshRes.status).toBe(401);
    expect(refreshRes.body.error.code).toBe("SESSION_IDLE_TIMEOUT");

    const dbToken = await prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(login.refreshToken) },
    });
    expect(dbToken).toBeNull();
  });

  it("lists active sessions, revokes single session, and logs out all other devices", async () => {
    const s1 = await loginAlumni("Mozilla/5.0 Chrome/121.0 Macintosh");
    const s2 = await loginAlumni("Mozilla/5.0 Safari/17.0 iPhone");
    const s3 = await loginAlumni("Mozilla/5.0 Firefox/122.0 Windows");

    const listRes = await s1.agent.get("/api/auth/sessions");
    expect(listRes.status).toBe(200);
    const items = listRes.body.data.items as Array<{
      id: string;
      isCurrent: boolean;
      userAgent: string | null;
    }>;
    expect(items.some((s) => s.id === s1.sessionId && s.isCurrent)).toBe(true);
    expect(items.some((s) => s.id === s2.sessionId && !s.isCurrent)).toBe(true);
    expect(items.some((s) => s.id === s3.sessionId && !s.isCurrent)).toBe(true);

    // Revoke single device (s2)
    const revokeRes = await s1.agent.delete(`/api/auth/sessions/${s2.sessionId}`);
    expect(revokeRes.status).toBe(200);

    const s2Me = await s2.agent.get("/api/auth/me");
    expect(s2Me.status).toBe(401);

    // Logout all other devices (kills s3, keeps s1 alive)
    const logoutAllRes = await s1.agent
      .post("/api/auth/logout-all")
      .send({ includeCurrent: false });
    expect(logoutAllRes.status).toBe(200);
    expect(logoutAllRes.body.data.revokedCount).toBeGreaterThanOrEqual(1);

    const s3Me = await s3.agent.get("/api/auth/me");
    expect(s3Me.status).toBe(401);

    const s1Me = await s1.agent.get("/api/auth/me");
    expect(s1Me.status).toBe(200);
  });
});
