import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";

const LOG_FILE = path.resolve(process.cwd(), "logs", "dev-outbox.log");

const TEST_EMAILS = [
  "rbac.alumni.flow@widyatama.ac.id",
  "rbac.created.admin@widyatama.ac.id",
  "rbac.unverified.job@widyatama.ac.id",
];
const TEST_NIMS = ["2499100001", "2499100002", "2499100003"];

describe("Wave 2 Admin RBAC, 5-Status Workflow, Governance & Audit Tests", () => {
  const superAdminAgent = request.agent(app);
  const verifikatorAgent = request.agent(app);
  const operatorAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const alumniAgent = request.agent(app);
  const unverifiedJobAgent = request.agent(app);

  let alumniUserId = "";
  let unverifiedJobUserId = "";
  let createdAdminId = "";
  const createdJobIds: string[] = [];
  const createdChangeRequestIds: string[] = [];
  const createdReportIds: string[] = [];

  async function cleanup() {
    if (createdJobIds.length > 0) {
      await prisma.jobPosting
        .deleteMany({ where: { id: { in: createdJobIds } } })
        .catch(() => undefined);
    }
    if (createdChangeRequestIds.length > 0) {
      await prisma.profileChangeRequest
        .deleteMany({ where: { id: { in: createdChangeRequestIds } } })
        .catch(() => undefined);
    }
    if (createdReportIds.length > 0) {
      await prisma.userReport
        .deleteMany({ where: { id: { in: createdReportIds } } })
        .catch(() => undefined);
    }
    await prisma.auditLog
      .deleteMany({
        where: {
          OR: [
            { actorEmail: { in: TEST_EMAILS } },
            { targetId: { in: [alumniUserId, createdAdminId].filter(Boolean) } },
            { summary: { contains: "2499100001" } },
            { summary: { contains: "rbac.created.admin" } },
            { summary: { contains: "RBAC Test Job" } },
            { summary: { contains: "RBAC Test Report" } },
          ],
        },
      })
      .catch(() => undefined);
    await prisma.user
      .deleteMany({
        where: {
          OR: [{ email: { in: TEST_EMAILS } }, { nim: { in: TEST_NIMS } }],
        },
      })
      .catch(() => undefined);
  }

  beforeAll(async () => {
    await cleanup();

    const saLogin = await superAdminAgent.post("/api/auth/admin-login").send({
      identifier: "admin.si@widyatama.ac.id",
      password: "AdminWidyatama#2026",
    });
    expect(saLogin.status).toBe(200);
    expect(saLogin.body.data.user.permissions).toContain("admins.manage");

    const verLogin = await verifikatorAgent.post("/api/auth/admin-login").send({
      identifier: "verifikator.si@widyatama.ac.id",
      password: "AdminWidyatama#2026",
    });
    expect(verLogin.status).toBe(200);

    const opLogin = await operatorAgent.post("/api/auth/admin-login").send({
      identifier: "operator.si@widyatama.ac.id",
      password: "AdminWidyatama#2026",
    });
    expect(opLogin.status).toBe(200);

    const vwLogin = await viewerAgent.post("/api/auth/admin-login").send({
      identifier: "viewer.si@widyatama.ac.id",
      password: "AdminWidyatama#2026",
    });
    expect(vwLogin.status).toBe(200);

    // Provision synthetic alumni for 5-status & governance tests
    const aRes = await superAdminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[0],
      email: TEST_EMAILS[0],
      fullName: "RBAC Flow Alumni",
      password: "Password#123",
      cohortYear: 2020,
      graduationYear: 2024,
      academicStatus: "ALUMNI",
      phone: "+628123456789",
      isVerified: false,
      verificationStatus: "PENDING",
    });
    expect(aRes.status).toBe(201);
    alumniUserId = aRes.body.data.user.id;
    await prisma.user.update({
      where: { id: alumniUserId },
      data: { emailVerifiedAt: new Date() },
    });

    const aLogin = await alumniAgent.post("/api/auth/login").send({
      identifier: TEST_EMAILS[0],
      password: "Password#123",
    });
    expect(aLogin.status).toBe(200);

    // Non-admin blocked from admin-login
    const nonAdminLogin = await request(app)
      .post("/api/auth/admin-login")
      .send({
        identifier: TEST_EMAILS[0],
        password: "Password#123",
      });
    expect(nonAdminLogin.status).toBe(403);
    expect(nonAdminLogin.body.error.code).toBe("ADMIN_REQUIRED");

    // Provision unverified user for pending job moderation test
    const ujRes = await superAdminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[2],
      email: TEST_EMAILS[2],
      fullName: "Unverified Job Poster",
      password: "Password#123",
      cohortYear: 2023,
      academicStatus: "STUDENT",
      isVerified: false,
      verificationStatus: "PENDING",
    });
    expect(ujRes.status).toBe(201);
    unverifiedJobUserId = ujRes.body.data.user.id;
    await prisma.user.update({
      where: { id: unverifiedJobUserId },
      data: { emailVerifiedAt: new Date() },
    });
    const ujLogin = await unverifiedJobAgent.post("/api/auth/login").send({
      identifier: TEST_EMAILS[2],
      password: "Password#123",
    });
    expect(ujLogin.status).toBe(200);
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it("Enforces CSRF protection against cross-site Origin headers", async () => {
    const evilRes = await superAdminAgent
      .post("/api/admin/registry")
      .set("Origin", "https://evil.example")
      .send({
        nim: "2499888777",
        fullName: "Evil CSRF",
        cohortYear: 2024,
        academicStatus: "STUDENT",
      });
    expect(evilRes.status).toBe(403);
    expect(evilRes.body.error.code).toBe("CSRF_FORBIDDEN");
  });

  it("Enforces granular 4-role RBAC permissions across all admin endpoints", async () => {
    // ALUMNI denied across admin endpoints
    expect((await alumniAgent.get("/api/admin/overview")).status).toBe(403);
    expect((await alumniAgent.get("/api/admin/registrations")).status).toBe(403);
    expect((await alumniAgent.get("/api/admin/audit-logs")).status).toBe(403);

    // ADMIN_VERIFIKATOR: allowed registrations, blocked from export.data, admins.manage, audit.read, users.write
    expect((await verifikatorAgent.get("/api/admin/registrations")).status).toBe(200);
    expect((await verifikatorAgent.get("/api/admin/export/users?format=csv")).status).toBe(403);
    expect((await verifikatorAgent.get("/api/admin/admins")).status).toBe(403);
    expect((await verifikatorAgent.get("/api/admin/audit-logs")).status).toBe(403);
    expect(
      (
        await verifikatorAgent
          .patch(`/api/admin/users/${alumniUserId}/account-status`)
          .send({ accountStatus: "INACTIVE" })
      ).status
    ).toBe(403);

    // ADMIN_OPERATOR: allowed users.write, export.data, moderation, reports; blocked from admins.manage, registrations.review, users.role, users.delete, audit.read
    expect((await operatorAgent.get("/api/admin/users")).status).toBe(200);
    expect((await operatorAgent.get("/api/admin/export/users?format=csv")).status).toBe(200);
    expect((await operatorAgent.get("/api/admin/admins")).status).toBe(403);
    expect((await operatorAgent.get("/api/admin/audit-logs")).status).toBe(403);
    expect(
      (
        await operatorAgent
          .post(`/api/admin/registrations/${alumniUserId}/status`)
          .send({ status: "UNDER_REVIEW" })
      ).status
    ).toBe(403);
    expect(
      (
        await operatorAgent
          .patch(`/api/admin/users/${alumniUserId}/role`)
          .send({ role: "ADMIN_VIEWER" })
      ).status
    ).toBe(403);
    expect(
      (await operatorAgent.delete(`/api/admin/users/${alumniUserId}`)).status
    ).toBe(403);

    // ADMIN_VIEWER: allowed overview, analytics, audit-logs, export; blocked from all mutations
    expect((await viewerAgent.get("/api/admin/overview?period=30d")).status).toBe(200);
    expect((await viewerAgent.get("/api/admin/analytics?period=30d")).status).toBe(200);
    expect((await viewerAgent.get("/api/admin/audit-logs")).status).toBe(200);
    expect((await viewerAgent.get("/api/admin/export/users?format=csv")).status).toBe(200);
    expect(
      (
        await viewerAgent
          .post(`/api/admin/registrations/${alumniUserId}/status`)
          .send({ status: "UNDER_REVIEW" })
      ).status
    ).toBe(403);
    expect(
      (
        await viewerAgent.post("/api/announcements").send({
          title: "Viewer Blocked Announcement",
          category: "Umum",
          body: "Viewer should not be able to publish announcements.",
        })
      ).status
    ).toBe(403);
    expect((await viewerAgent.get("/api/admin/admins")).status).toBe(403);

    // SUPER_ADMIN: manages admins list & creation
    const adminsList = await superAdminAgent.get("/api/admin/admins");
    expect(adminsList.status).toBe(200);
    expect(adminsList.body.data.length).toBeGreaterThanOrEqual(4);

    const createAdminRes = await superAdminAgent.post("/api/admin/admins").send({
      nim: TEST_NIMS[1],
      email: TEST_EMAILS[1],
      fullName: "New Test Operator",
      password: "Password#123",
      role: "ADMIN_OPERATOR",
      roleTitle: "Operator Uji",
    });
    expect(createAdminRes.status).toBe(201);
    createdAdminId = createAdminRes.body.data.user.id;
    expect(createAdminRes.body.data.user.role).toBe("ADMIN_OPERATOR");
  });

  it("Runs 5-status registration workflow, strips internalNote for alumni, and writes emails to dev-outbox.log", async () => {
    // Rejecting or requesting revision without reason returns 400
    const missingReason = await verifikatorAgent
      .post(`/api/admin/registrations/${alumniUserId}/status`)
      .send({ status: "NEEDS_REVISION" });
    expect(missingReason.status).toBe(400);

    // 1. PENDING -> UNDER_REVIEW
    const underReviewRes = await verifikatorAgent
      .post(`/api/admin/registrations/${alumniUserId}/status`)
      .send({
        status: "UNDER_REVIEW",
        reason: "Sedang dicocokkan dengan data akademik.",
        internalNote: "RAHASIA_INTERNAL_NOTE_123",
      });
    expect(underReviewRes.status).toBe(200);
    expect(underReviewRes.body.data.user.verificationStatus).toBe("UNDER_REVIEW");
    expect(underReviewRes.body.data.user.internalAdminNote).toBe("RAHASIA_INTERNAL_NOTE_123");

    // 2. UNDER_REVIEW -> NEEDS_REVISION
    const needsRevRes = await verifikatorAgent
      .post(`/api/admin/registrations/${alumniUserId}/status`)
      .send({
        status: "NEEDS_REVISION",
        reason: "Mohon lengkapi tahun lulus dan nama lengkap.",
      });
    expect(needsRevRes.status).toBe(200);
    expect(needsRevRes.body.data.user.verificationStatus).toBe("NEEDS_REVISION");

    // Alumni views registration history: internalNote MUST be stripped!
    const alumniHistRes = await alumniAgent.get("/api/users/me/registration-history");
    expect(alumniHistRes.status).toBe(200);
    expect(alumniHistRes.body.data.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(alumniHistRes.body)).not.toContain("RAHASIA_INTERNAL_NOTE_123");
    expect(alumniHistRes.body.data[0].internalNote).toBeUndefined();

    // Admin views registration detail: internalNote IS present!
    const adminRegDetail = await verifikatorAgent.get(
      `/api/admin/registrations/${alumniUserId}`
    );
    expect(adminRegDetail.status).toBe(200);
    expect(JSON.stringify(adminRegDetail.body)).toContain("RAHASIA_INTERNAL_NOTE_123");

    // 3. Alumni resubmits verification with corrected data
    const resubmitRes = await alumniAgent
      .patch("/api/users/me/resubmit-verification")
      .field("fullName", "RBAC Flow Alumni Corrected")
      .field("graduationYear", "2024");
    expect(resubmitRes.status).toBe(200);
    expect(resubmitRes.body.data.user.verificationStatus).toBe("PENDING");
    expect(resubmitRes.body.data.user.fullName).toBe("RBAC Flow Alumni Corrected");

    // 4. Verifikator approves -> APPROVED
    const approveRes = await verifikatorAgent
      .post(`/api/admin/registrations/${alumniUserId}/status`)
      .send({
        status: "APPROVED",
        reason: "Terverifikasi sesuai data alumni.",
      });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.user.verificationStatus).toBe("APPROVED");
    expect(approveRes.body.data.user.isVerified).toBe(true);

    // Confirm dev-outbox.log captured workflow emails
    const outbox = fs.existsSync(LOG_FILE)
      ? fs.readFileSync(LOG_FILE, "utf8")
      : "";
    expect(outbox).toContain(`TO: ${TEST_EMAILS[0]}`);
    expect(outbox).toContain("Pendaftaran Akun Forum Alumni SI Sedang Ditinjau");
    expect(outbox).toContain("Perlu Revisi Berkas Verifikasi");
    expect(outbox).toContain("Selamat! Keanggotaan Forum Alumni SI Anda Disetujui");
  });

  it("Separates AccountStatus (SUSPENDED blocks login & kills sessions) and supports privacy, requests, reports, job moderation & audit logs", async () => {
    // 1. Directory privacy controls
    const privOff = await alumniAgent.patch("/api/users/me/privacy").send({
      isVisibleInDirectory: false,
    });
    expect(privOff.status).toBe(200);

    const hiddenDir = await superAdminAgent.get(
      `/api/users/directory?search=${encodeURIComponent(TEST_NIMS[0])}`
    );
    expect(hiddenDir.status).toBe(200);
    expect(hiddenDir.body.data.items.length).toBe(0);

    const privOn = await alumniAgent.patch("/api/users/me/privacy").send({
      isVisibleInDirectory: true,
      showEmailInDirectory: true,
      showPhoneInDirectory: true,
    });
    expect(privOn.status).toBe(200);

    const visibleDir = await superAdminAgent.get(
      `/api/users/directory?search=${encodeURIComponent(TEST_NIMS[0])}&graduationYear=2024`
    );
    expect(visibleDir.status).toBe(200);
    expect(visibleDir.body.data.items.length).toBe(1);
    expect(visibleDir.body.data.items[0].email).toBe(TEST_EMAILS[0]);
    expect(visibleDir.body.data.items[0].phone).toBe("+628123456789");
    expect(Array.isArray(visibleDir.body.data.facets.graduationYears)).toBe(true);

    // 2. ProfileChangeRequest (ACADEMIC_CORRECTION -> APPROVED updates User)
    const reqCreate = await alumniAgent.post("/api/requests").send({
      type: "ACADEMIC_CORRECTION",
      payload: {
        graduationYear: 2025,
        studyProgram: "Sistem Informasi",
      },
      reason: "Koreksi tahun lulus sesuai ijazah resmi wisuda 2025.",
    });
    expect(reqCreate.status).toBe(201);
    const changeReqId = reqCreate.body.data.id as string;
    createdChangeRequestIds.push(changeReqId);

    const myReqs = await alumniAgent.get("/api/requests/me");
    expect(myReqs.status).toBe(200);
    expect(myReqs.body.data.some((r: { id: string }) => r.id === changeReqId)).toBe(true);

    const reviewReq = await operatorAgent
      .post(`/api/admin/change-requests/${changeReqId}/review`)
      .send({
        decision: "APPROVED",
        reviewNote: "Koreksi tahun lulus disetujui.",
      });
    expect(reviewReq.status).toBe(200);
    expect(reviewReq.body.data.status).toBe("APPROVED");

    const updatedAlumni = await prisma.user.findUnique({
      where: { id: alumniUserId },
    });
    expect(updatedAlumni?.graduationYear).toBe(2025);

    // 3. UserReport submission & resolution
    const repCreate = await alumniAgent.post("/api/reports").send({
      targetType: "GENERAL_FEEDBACK",
      subject: "RBAC Test Report Feedback",
      description: "Saran penambahan filter angkatan lulus di halaman analitik.",
    });
    expect(repCreate.status).toBe(201);
    const reportId = repCreate.body.data.id as string;
    createdReportIds.push(reportId);

    const myReports = await alumniAgent.get("/api/reports/me");
    expect(myReports.status).toBe(200);
    expect(myReports.body.data.some((r: { id: string }) => r.id === reportId)).toBe(true);

    const resolveRep = await operatorAgent
      .post(`/api/admin/reports/${reportId}/review`)
      .send({
        status: "RESOLVED",
        resolutionNote: "Masukan telah dicatat pada roadmap pengembangan.",
      });
    expect(resolveRep.status).toBe(200);
    expect(resolveRep.body.data.status).toBe("RESOLVED");

    // 4. JobPosting moderation (unverified POST blocked 403; seed PENDING job -> operator APPROVES -> public)
    const blockedUnverifiedJob = await unverifiedJobAgent.post("/api/jobs").send({
      roleTitle: "RBAC Test Job Analyst",
      company: "PT Moderasi Karya",
      workMode: "Hybrid",
      location: "Bandung",
      description: "Lowongan pengujian moderasi oleh administrator operator.",
    });
    expect(blockedUnverifiedJob.status).toBe(403);
    expect(blockedUnverifiedJob.body.error.code).toBe("VERIFICATION_REQUIRED");

    const seededPendingJob = await prisma.jobPosting.create({
      data: {
        referrerId: unverifiedJobUserId,
        roleTitle: "RBAC Test Job Analyst",
        company: "PT Moderasi Karya",
        workMode: "Hybrid",
        location: "Bandung",
        description: "Lowongan pengujian moderasi oleh administrator operator.",
        moderationStatus: "PENDING",
        isActive: true,
      },
    });
    const pendingJobId = seededPendingJob.id;
    createdJobIds.push(pendingJobId);

    // Hidden from public GET /api/jobs, visible to operator moderation queue & owner after approval
    const pubJobsBefore = await superAdminAgent.get("/api/jobs?search=RBAC%20Test%20Job");
    expect(pubJobsBefore.body.data.items.length).toBe(0);

    const modQueue = await operatorAgent.get("/api/admin/moderation/jobs?moderationStatus=PENDING");
    expect(modQueue.status).toBe(200);
    expect(
      modQueue.body.data.items.some((j: { id: string }) => j.id === pendingJobId)
    ).toBe(true);

    const modApprove = await operatorAgent
      .post(`/api/admin/moderation/jobs/${pendingJobId}`)
      .send({
        moderationStatus: "APPROVED",
        moderationNote: "Lowongan valid dan terverifikasi.",
      });
    expect(modApprove.status).toBe(200);
    expect(modApprove.body.data.moderationStatus).toBe("APPROVED");

    const pubJobsAfter = await superAdminAgent.get("/api/jobs?search=RBAC%20Test%20Job");
    expect(pubJobsAfter.body.data.items.length).toBe(1);

    // 5. Event participants & User detail & Overview & Audit Logs
    const eventsRes = await superAdminAgent.get("/api/events");
    const firstEventId = eventsRes.body.data[0].id as string;
    const participantsRes = await operatorAgent.get(
      `/api/admin/events/${firstEventId}/participants`
    );
    expect(participantsRes.status).toBe(200);
    expect(Array.isArray(participantsRes.body.data.participants)).toBe(true);

    const userDetailRes = await viewerAgent.get(
      `/api/admin/users/${alumniUserId}/detail`
    );
    expect(userDetailRes.status).toBe(200);
    expect(userDetailRes.body.data.registrationHistory.length).toBeGreaterThanOrEqual(2);
    expect(userDetailRes.body.data.changeRequests.length).toBe(1);

    const overviewRes = await viewerAgent.get("/api/admin/overview?period=30d");
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.metrics.totalAlumni).toBeGreaterThanOrEqual(8);
    expect(overviewRes.body.data.registrationTrend.length).toBe(30);

    const auditLogsRes = await viewerAgent.get(
      "/api/admin/audit-logs?action=JOB_MODERATED"
    );
    expect(auditLogsRes.status).toBe(200);
    expect(auditLogsRes.body.data.items.length).toBeGreaterThanOrEqual(1);

    // 6. AccountStatus SUSPENDED invalidates existing sessions & blocks login with 403 ACCOUNT_SUSPENDED
    const suspendRes = await operatorAgent
      .patch(`/api/admin/users/${alumniUserId}/account-status`)
      .send({
        accountStatus: "SUSPENDED",
        reason: "Pelanggaran tata tertib uji coba.",
      });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.user.accountStatus).toBe("SUSPENDED");
    expect(suspendRes.body.data.user.isVerified).toBe(true); // VerificationStatus remains APPROVED!

    // Existing alumniAgent session should now be invalidated
    const meAfterSuspend = await alumniAgent.get("/api/auth/me");
    expect(meAfterSuspend.status).toBe(401);

    // New login attempt blocked with 403 ACCOUNT_SUSPENDED
    const loginWhileSuspended = await request(app).post("/api/auth/login").send({
      identifier: TEST_EMAILS[0],
      password: "Password#123",
    });
    expect(loginWhileSuspended.status).toBe(403);
    expect(loginWhileSuspended.body.error.code).toBe("ACCOUNT_SUSPENDED");
  });
});
