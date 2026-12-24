import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";

const LOG_FILE = path.resolve(process.cwd(), "logs", "dev-outbox.log");

async function cleanupTestUsers(emails: string[], nims: string[]) {
  await prisma.user.deleteMany({
    where: {
      OR: [{ email: { in: emails } }, { nim: { in: nims } }],
    },
  });
}

function extractLatestOtpAndTokenForEmail(email: string): {
  otp: string | null;
  token: string | null;
} {
  if (!fs.existsSync(LOG_FILE)) {
    return { otp: null, token: null };
  }
  const content = fs.readFileSync(LOG_FILE, "utf8");
  const blocks = content.split("============================================================");
  let latestOtp: string | null = null;
  let latestToken: string | null = null;

  for (const block of blocks) {
    if (!block.includes(`TO: ${email}`)) continue;
    const otpMatch = block.match(/Kode OTP verifikasi Anda:\s*(\d{6})/);
    if (otpMatch) latestOtp = otpMatch[1];
    const verifyMatch = block.match(/verify-email\?token=([a-f0-9]+)/);
    if (verifyMatch) latestToken = verifyMatch[1];
    const resetMatch = block.match(/reset-password\?token=([a-f0-9]+)/);
    if (resetMatch) latestToken = resetMatch[1];
  }

  return { otp: latestOtp, token: latestToken };
}

describe("Backend Core: Health, Auth, Campus Verification, and Users Directory", () => {
  const registryTestEmail = "bima.nugraha.test@widyatama.ac.id";
  const registryTestNim = "2406999001"; // Seeded in AcademicRegistry ("Bima Nugraha")

  const unregTestEmail = "citra.test@student.itb.ac.id";
  const unregTestNim = "2406999999";

  const disallowedEmail = "someone@disallowed-mail.example";
  const disallowedNim = "2406999888";

  beforeAll(async () => {
    await cleanupTestUsers(
      [registryTestEmail, unregTestEmail, disallowedEmail],
      [registryTestNim, unregTestNim, disallowedNim]
    );
  });

  afterAll(async () => {
    await cleanupTestUsers(
      [registryTestEmail, unregTestEmail, disallowedEmail],
      [registryTestNim, unregTestNim, disallowedNim]
    );
    await prisma.$disconnect();
  });

  it("GET /health returns 200 and connected database", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe("ok");
    expect(res.body.data.database).toBe("connected");
  });

  it("GET /api/health returns 200 and connected database", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe("ok");
    expect(res.body.data.database).toBe("connected");
  });

  it("POST /api/auth/register rejects disallowed email domains", async () => {
    const res = await request(app).post("/api/auth/register").send({
      fullName: "Test User",
      nim: disallowedNim,
      cohortYear: 2024,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      academicStatus: "STUDENT",
      email: disallowedEmail,
      password: "Password#123",
      confirmPassword: "Password#123",
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("EMAIL_DOMAIN_NOT_ALLOWED");
  });

  it("Register + verify-email OTP auto-verifies when AcademicRegistry matches", async () => {
    const regRes = await request(app).post("/api/auth/register").send({
      fullName: "  Bima   Nugraha ",
      nim: registryTestNim,
      cohortYear: 2024,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Business Intelligence",
      academicStatus: "STUDENT",
      email: registryTestEmail,
      password: "Password#123",
      confirmPassword: "Password#123",
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.requiresEmailVerification).toBe(true);
    expect(regRes.body.data.registryMatched).toBe(true);
    expect(regRes.body.data.user.verificationStatus).toBe("PENDING");
    expect(regRes.body.data.user.accountStatus).toBe("ACTIVE");
    expect(regRes.body.data.user.internalAdminNote).toBeUndefined();
    expect(JSON.stringify(regRes.body)).not.toContain("passwordHash");

    // Login before email verification returns 403 EMAIL_NOT_VERIFIED with details.email
    const unverifiedLogin = await request(app).post("/api/auth/login").send({
      identifier: registryTestEmail,
      password: "Password#123",
    });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    expect(unverifiedLogin.body.error.details.email).toBe(registryTestEmail);

    // Wrong OTP increments attempts and returns 400
    const badOtp = await request(app).post("/api/auth/verify-email").send({
      email: registryTestEmail,
      otp: "000000",
    });
    expect(badOtp.status).toBe(400);
    expect(badOtp.body.error.code).toBe("INVALID_OTP");

    // Correct OTP from dev-outbox verifies email & auto-sets APPROVED via AcademicRegistry
    const { otp } = extractLatestOtpAndTokenForEmail(registryTestEmail);
    expect(otp).toMatch(/^\d{6}$/);

    const verifyRes = await request(app).post("/api/auth/verify-email").send({
      email: registryTestEmail,
      otp,
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verificationStatus).toBe("APPROVED");
    expect(verifyRes.body.data.user.isVerified).toBe(true);
    expect(verifyRes.body.data.user.emailVerifiedAt).toBeTruthy();

    // Login using NIM works and sets HttpOnly cookie
    const agent = request.agent(app);
    const loginRes = await agent.post("/api/auth/login").send({
      identifier: registryTestNim,
      password: "Password#123",
      rememberMe: true,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers["set-cookie"]).toBeDefined();

    // GET /api/auth/me and GET /api/users/me return user
    const meRes = await agent.get("/api/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.nim).toBe(registryTestNim);

    const userMeRes = await agent.get("/api/users/me");
    expect(userMeRes.status).toBe(200);
    expect(userMeRes.body.data.user.email).toBe(registryTestEmail);

    // PATCH /api/users/me updates profile
    const patchRes = await agent.patch("/api/users/me").send({
      roleTitle: "Mahasiswa Riset BI",
      city: "Bandung",
      linkedinUrl: "https://linkedin.com/in/bima-nugraha",
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user.roleTitle).toBe("Mahasiswa Riset BI");
    expect(patchRes.body.data.user.city).toBe("Bandung");

    // POST /api/users/me/change-password updates password
    const changePwRes = await agent.post("/api/users/me/change-password").send({
      currentPassword: "Password#123",
      newPassword: "Password#789",
      confirmNewPassword: "Password#789",
    });
    expect(changePwRes.status).toBe(200);

    // POST /api/auth/logout clears session
    const logoutRes = await agent.post("/api/auth/logout");
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get("/api/auth/me");
    expect(meAfterLogout.status).toBe(401);

    // 5 failed login attempts lock account (423 ACCOUNT_LOCKED)
    for (let i = 0; i < 5; i++) {
      const failRes = await request(app).post("/api/auth/login").send({
        identifier: registryTestEmail,
        password: "WrongPassword#1",
      });
      expect(failRes.status).toBe(401);
    }

    const lockedRes = await request(app).post("/api/auth/login").send({
      identifier: registryTestEmail,
      password: "Password#789",
    });
    expect(lockedRes.status).toBe(423);
    expect(lockedRes.body.error.code).toBe("ACCOUNT_LOCKED");
  });

  it("Unmatched NIM sets PENDING and supports KTM upload + forgot/reset password", async () => {
    // Register with multipart + fake PNG buffer
    const regRes = await request(app)
      .post("/api/auth/register")
      .field("fullName", "Citra Test")
      .field("nim", unregTestNim)
      .field("cohortYear", "2023")
      .field("university", "Institut Teknologi Bandung")
      .field("faculty", "STEI")
      .field("studyProgram", "Sistem Informasi")
      .field("academicStatus", "STUDENT")
      .field("email", unregTestEmail)
      .field("password", "Password#123")
      .field("confirmPassword", "Password#123")
      .attach("verificationDocument", Buffer.from("fake-png-content"), {
        filename: "ktm.png",
        contentType: "image/png",
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.data.registryMatched).toBe(false);
    expect(regRes.body.data.user.verificationDocPath).toMatch(/^uploads\//);

    // Clean up uploaded file at end if needed
    const uploadedRelPath = regRes.body.data.user.verificationDocPath as string;

    // Resend immediately hits 60s cooldown
    const resendCooldown = await request(app)
      .post("/api/auth/resend-verification")
      .send({ email: unregTestEmail });
    expect(resendCooldown.status).toBe(429);
    expect(resendCooldown.body.error.code).toBe("RESEND_COOLDOWN");

    // Verify via link token
    const { token } = extractLatestOtpAndTokenForEmail(unregTestEmail);
    expect(token).toBeTruthy();

    const verifyRes = await request(app)
      .post("/api/auth/verify-email")
      .send({ token });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verificationStatus).toBe("PENDING");
    expect(verifyRes.body.data.user.isVerified).toBe(false);

    // Login, upload new KTM document, change password, forgot & reset password
    const agent = request.agent(app);
    const loginRes = await agent.post("/api/auth/login").send({
      identifier: unregTestEmail,
      password: "Password#123",
    });
    expect(loginRes.status).toBe(200);

    const uploadRes = await agent
      .post("/api/users/me/verification-document")
      .attach("verificationDocument", Buffer.from("%PDF-1.4"), {
        filename: "ktm-baru.pdf",
        contentType: "application/pdf",
      });
    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.data.user.verificationStatus).toBe("PENDING");
    const newDocRelPath = uploadRes.body.data.user.verificationDocPath as string;
    expect(newDocRelPath).toMatch(/\.pdf$/);

    // Clean up uploaded files from disk
    await fs.promises
      .unlink(path.resolve(process.cwd(), uploadedRelPath))
      .catch(() => undefined);
    await fs.promises
      .unlink(path.resolve(process.cwd(), newDocRelPath))
      .catch(() => undefined);

    // Forgot password always returns 200
    const forgotRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: unregTestEmail });
    expect(forgotRes.status).toBe(200);

    const { token: resetToken } = extractLatestOtpAndTokenForEmail(unregTestEmail);
    expect(resetToken).toBeTruthy();

    const resetRes = await request(app).post("/api/auth/reset-password").send({
      token: resetToken,
      password: "NewPassword#456",
      confirmPassword: "NewPassword#456",
    });
    expect(resetRes.status).toBe(200);

    // Old session should be invalidated after password reset
    const meAfterReset = await agent.get("/api/auth/me");
    expect(meAfterReset.status).toBe(401);

    // Login with new password succeeds
    const loginNewRes = await request(app).post("/api/auth/login").send({
      identifier: unregTestEmail,
      password: "NewPassword#456",
    });
    expect(loginNewRes.status).toBe(200);
  });

  it("GET /api/users/directory requires verified auth and returns paginated items, facets, and filters cleanly", async () => {
    const unauthDir = await request(app).get("/api/users/directory?limit=3&page=1");
    expect(unauthDir.status).toBe(401);

    const rakaAgent = request.agent(app);
    const loginRes = await rakaAgent.post("/api/auth/login").send({
      identifier: "raka.pradipta@widyatama.ac.id",
      password: "Widyatama#2026",
    });
    expect(loginRes.status).toBe(200);

    const res = await rakaAgent.get("/api/users/directory?limit=3&page=1");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data.items.length).toBeGreaterThanOrEqual(3);
    expect(Array.isArray(res.body.data.facets.cohorts)).toBe(true);
    expect(Array.isArray(res.body.data.facets.studyPrograms)).toBe(true);
    expect(Array.isArray(res.body.data.facets.concentrations)).toBe(true);
    expect(res.body.meta.total).toBeGreaterThanOrEqual(5);

    const searchRes = await rakaAgent.get(
      "/api/users/directory?search=Amartha&academicStatus=ALUMNI"
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items.some((u: { fullName: string }) => u.fullName === "Raka Pradipta")).toBe(true);
  });

  it("Seeded user login works and unauthenticated /api/auth/me returns 401", async () => {
    const unauth = await request(app).get("/api/auth/me");
    expect(unauth.status).toBe(401);

    const loginRes = await request(app).post("/api/auth/login").send({
      identifier: "raka.pradipta@widyatama.ac.id",
      password: "Widyatama#2026",
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.fullName).toBe("Raka Pradipta");
    expect(loginRes.body.data.user.permissions).toEqual([
      "community.access",
      "threads.create",
      "jobs.create",
      "events.create",
    ]);
  });

  it("POST /api/auth/admin-login enforces RBAC, rejects ALUMNI, and blocks SUSPENDED accounts", async () => {
    // Non-admin cannot use admin-login
    const alumniAttempt = await request(app).post("/api/auth/admin-login").send({
      identifier: "raka.pradipta@widyatama.ac.id",
      password: "Widyatama#2026",
    });
    expect(alumniAttempt.status).toBe(403);
    expect(alumniAttempt.body.error.code).toBe("ADMIN_REQUIRED");

    // Verifikator can use admin-login and receives role permissions (without export.data)
    const verifikatorRes = await request(app).post("/api/auth/admin-login").send({
      identifier: "verifikator.si@widyatama.ac.id",
      password: "AdminWidyatama#2026",
    });
    expect(verifikatorRes.status).toBe(200);
    expect(verifikatorRes.body.data.user.role).toBe("ADMIN_VERIFIKATOR");
    expect(verifikatorRes.body.data.user.permissions).toContain("registrations.review");
    expect(verifikatorRes.body.data.user.permissions).not.toContain("export.data");

    // Suspended account cannot log in (403 ACCOUNT_SUSPENDED with suspendReason)
    const suspendedAttempt = await request(app).post("/api/auth/login").send({
      identifier: "citra.lestari@widyatama.ac.id",
      password: "Widyatama#2026",
    });
    expect(suspendedAttempt.status).toBe(403);
    expect(suspendedAttempt.body.error.code).toBe("ACCOUNT_SUSPENDED");
    expect(suspendedAttempt.body.error.details.suspendReason).toBeTruthy();

    // CSRF protection blocks forged cross-origin POST
    const csrfBlocked = await request(app)
      .post("/api/auth/login")
      .set("Origin", "https://evil.example.com")
      .send({
        identifier: "raka.pradipta@widyatama.ac.id",
        password: "Widyatama#2026",
      });
    expect(csrfBlocked.status).toBe(403);
    expect(csrfBlocked.body.error.code).toBe("CSRF_FORBIDDEN");
  });
});
