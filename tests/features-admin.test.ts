import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";

const TEST_EMAILS = [
  "feat.verified@widyatama.ac.id",
  "feat.unverified@widyatama.ac.id",
  "feat.admincreated@widyatama.ac.id",
  "feat.verified2@widyatama.ac.id",
];
const TEST_NIMS = ["2499000001", "2499000002", "2499000003", "2499000004"];
const TEST_REGISTRY_NIM = "2499000099";

describe("Feature Modules & Admin Integration Tests", () => {
  const adminAgent = request.agent(app);
  const verifiedAgent = request.agent(app);
  const verified2Agent = request.agent(app);
  const unverifiedAgent = request.agent(app);

  let verifiedUserId = "";
  let unverifiedUserId = "";
  let adminCreatedUserId = "";
  let uploadedDocPath = "";

  const createdThreadIds: string[] = [];
  const createdEventIds: string[] = [];
  const createdJobIds: string[] = [];
  const createdAnnouncementIds: string[] = [];
  const createdRegistryIds: string[] = [];

  async function cleanupTestArtifacts() {
    if (createdThreadIds.length > 0) {
      await prisma.thread
        .deleteMany({ where: { id: { in: createdThreadIds } } })
        .catch(() => undefined);
    }
    if (createdEventIds.length > 0) {
      await prisma.event
        .deleteMany({ where: { id: { in: createdEventIds } } })
        .catch(() => undefined);
    }
    if (createdJobIds.length > 0) {
      await prisma.jobPosting
        .deleteMany({ where: { id: { in: createdJobIds } } })
        .catch(() => undefined);
    }
    if (createdAnnouncementIds.length > 0) {
      await prisma.contentComment
        .deleteMany({
          where: {
            targetType: "ANNOUNCEMENT",
            targetId: { in: createdAnnouncementIds },
          },
        })
        .catch(() => undefined);
      await prisma.announcement
        .deleteMany({ where: { id: { in: createdAnnouncementIds } } })
        .catch(() => undefined);
    }
    if (createdJobIds.length > 0) {
      await prisma.contentComment
        .deleteMany({
          where: { targetType: "JOB", targetId: { in: createdJobIds } },
        })
        .catch(() => undefined);
    }
    if (createdEventIds.length > 0) {
      await prisma.contentComment
        .deleteMany({
          where: { targetType: "EVENT", targetId: { in: createdEventIds } },
        })
        .catch(() => undefined);
    }
    await prisma.auditLog
      .deleteMany({
        where: {
          OR: [
            { targetId: { in: [...createdThreadIds, ...createdEventIds, ...createdJobIds, ...createdAnnouncementIds] } },
            { summary: { contains: "24990000" } },
            { summary: { contains: "feat." } },
          ],
        },
      })
      .catch(() => undefined);
    await prisma.academicRegistry
      .deleteMany({
        where: {
          OR: [{ nim: TEST_REGISTRY_NIM }, { id: { in: createdRegistryIds } }],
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

    if (uploadedDocPath) {
      await fs.promises
        .unlink(path.resolve(process.cwd(), uploadedDocPath))
        .catch(() => undefined);
    }
  }

  beforeAll(async () => {
    await cleanupTestArtifacts();

    // 1. Login seeded admin
    const adminLogin = await adminAgent.post("/api/auth/login").send({
      identifier: "admin.si@widyatama.ac.id",
      password: "AdminWidyatama#2026",
    });
    expect(adminLogin.status).toBe(200);

    // 2. Provision one verified alumni test user and one unverified student test user
    const vRes = await adminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[0],
      email: TEST_EMAILS[0],
      fullName: "Test Alumni Verified",
      password: "Password#123",
      cohortYear: 2020,
      academicStatus: "ALUMNI",
      role: "ALUMNI",
      roleTitle: "QA Engineer",
      company: "PT Uji Coba",
      city: "Bandung",
      isVerified: true,
    });
    expect(vRes.status).toBe(201);
    verifiedUserId = vRes.body.data.user.id;

    const uvRes = await adminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[1],
      email: TEST_EMAILS[1],
      fullName: "Test Student Unverified",
      password: "Password#123",
      cohortYear: 2024,
      academicStatus: "STUDENT",
      role: "ALUMNI",
      isVerified: false,
      verificationStatus: "PENDING",
    });
    expect(uvRes.status).toBe(201);
    unverifiedUserId = uvRes.body.data.user.id;

    // Set emailVerifiedAt on unverifiedUser so they can log in while verificationStatus remains PENDING
    await prisma.user.update({
      where: { id: unverifiedUserId },
      data: { emailVerifiedAt: new Date() },
    });

    const vLogin = await verifiedAgent.post("/api/auth/login").send({
      identifier: TEST_EMAILS[0],
      password: "Password#123",
    });
    expect(vLogin.status).toBe(200);

    const uvLogin = await unverifiedAgent.post("/api/auth/login").send({
      identifier: TEST_EMAILS[1],
      password: "Password#123",
    });
    expect(uvLogin.status).toBe(200);

    const v2Res = await adminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[3],
      email: TEST_EMAILS[3],
      fullName: "Test Alumni Two",
      password: "Password#123",
      cohortYear: 2021,
      academicStatus: "ALUMNI",
      role: "ALUMNI",
      isVerified: true,
    });
    expect(v2Res.status).toBe(201);
    const v2Login = await verified2Agent.post("/api/auth/login").send({
      identifier: TEST_EMAILS[3],
      password: "Password#123",
    });
    expect(v2Login.status).toBe(200);
  });

  afterAll(async () => {
    await cleanupTestArtifacts();
    await prisma.$disconnect();
  });

  it("GET /api/categories requires verified auth and returns ordered categories", async () => {
    const unauth = await request(app).get("/api/categories");
    expect(unauth.status).toBe(401);

    const res = await verifiedAgent.get("/api/categories");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(4);
    expect(res.body.data[0]).toMatchObject({
      slug: "karir-loker",
      name: "Karir & Loker",
      sortOrder: 1,
    });
  });

  it("Threads CRUD, filtering, sorting, replies, notification, support & bookmark toggles work with RBAC", async () => {
    const catsRes = await verifiedAgent.get("/api/categories");
    const firstCat = catsRes.body.data[0];

    // Unauthenticated POST fails with 401
    const unauthPost = await request(app).post("/api/threads").send({
      title: "Judul Diskusi Test Unauth",
      categoryId: firstCat.id,
      body: "Isi diskusi yang cukup panjang untuk validasi dua puluh karakter.",
    });
    expect(unauthPost.status).toBe(401);

    // Invalid short body fails with 400
    const badPost = await verifiedAgent.post("/api/threads").send({
      title: "Pendek",
      categoryId: firstCat.id,
      body: "Terlalu pendek",
    });
    expect(badPost.status).toBe(400);
    expect(badPost.body.error.code).toBe("VALIDATION_ERROR");

    // Create thread -> starts PENDING for non-moderator, visible in ?mine=true, hidden from public
    const createRes = await verifiedAgent.post("/api/threads").send({
      title: "Diskusi Integrasi Arsitektur Backend Forum Alumni",
      categoryId: firstCat.id,
      body: "Ini adalah konten diskusi integrasi untuk menguji pembuatan utas, balasan, dukungan, dan bookmark di PostgreSQL.",
    });
    expect(createRes.status).toBe(201);
    const threadId = createRes.body.data.id as string;
    createdThreadIds.push(threadId);
    expect(createRes.body.data.moderationStatus).toBe("PENDING");
    expect(createRes.body.data.author.fullName).toBe("Test Alumni Verified");
    expect(createRes.body.data.author.initials).toBe("TV");
    expect(JSON.stringify(createRes.body)).not.toContain("passwordHash");

    // Hidden from public feed & other user detail while PENDING
    const publicBeforeApprove = await verified2Agent.get(
      `/api/threads?category=${firstCat.slug}&search=Integrasi&sort=latest`
    );
    expect(publicBeforeApprove.status).toBe(200);
    expect(
      publicBeforeApprove.body.data.items.some((t: { id: string }) => t.id === threadId)
    ).toBe(false);
    expect((await verified2Agent.get(`/api/threads/${threadId}`)).status).toBe(404);

    // Visible in ?mine=true & owner detail
    const mineBeforeApprove = await verifiedAgent.get("/api/threads?mine=true");
    expect(mineBeforeApprove.status).toBe(200);
    expect(
      mineBeforeApprove.body.data.items.some((t: { id: string }) => t.id === threadId)
    ).toBe(true);

    // Admin approves thread via /api/admin/moderation/threads/:id
    const modThreadApprove = await adminAgent
      .post(`/api/admin/moderation/threads/${threadId}`)
      .send({ moderationStatus: "APPROVED", moderationNote: "Layak tayang." });
    expect(modThreadApprove.status).toBe(200);
    expect(modThreadApprove.body.data.moderationStatus).toBe("APPROVED");

    // Filter by category slug & search now includes approved thread
    const listRes = await verifiedAgent.get(
      `/api/threads?category=${firstCat.slug}&search=Integrasi&sort=latest`
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items.some((t: { id: string }) => t.id === threadId)).toBe(true);
    expect(listRes.body.data.meta.total).toBeGreaterThanOrEqual(1);

    // Filter by "Semua" returns items
    const allCatRes = await verifiedAgent.get("/api/threads?category=Semua&sort=popular");
    expect(allCatRes.status).toBe(200);
    expect(allCatRes.body.data.items.length).toBeGreaterThanOrEqual(1);

    // Non-author cannot PATCH thread (403)
    const forbidPatch = await verified2Agent
      .patch(`/api/threads/${threadId}`)
      .send({ title: "Judul Diubah Orang Lain Yang Panjang" });
    expect(forbidPatch.status).toBe(403);

    // Author cannot pin thread (403)
    const forbidPin = await verifiedAgent
      .patch(`/api/threads/${threadId}`)
      .send({ isPinned: true });
    expect(forbidPin.status).toBe(403);

    // Author can update title
    const patchRes = await verifiedAgent.patch(`/api/threads/${threadId}`).send({
      title: "Diskusi Integrasi Arsitektur Backend Forum Alumni (Updated)",
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.title).toContain("(Updated)");

    // Reply by another user creates Notification for thread author
    const replyRes = await verified2Agent
      .post(`/api/threads/${threadId}/replies`)
      .send({ content: "Terima kasih atas pembahasannya, sangat bermanfaat!" });
    expect(replyRes.status).toBe(201);
    const replyId = replyRes.body.data.id as string;

    const notifRes = await verifiedAgent.get("/api/notifications");
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.unreadCount).toBeGreaterThanOrEqual(1);
    const replyNotif = notifRes.body.data.items.find(
      (n: { linkUrl?: string }) => n.linkUrl === `/threads/${threadId}`
    );
    expect(replyNotif).toBeDefined();

    // Another user cannot mark verifiedUser's notification read (403)
    const forbidReadNotif = await verified2Agent.patch(
      `/api/notifications/${replyNotif.id}/read`
    );
    expect(forbidReadNotif.status).toBe(403);

    // Thread author marks notification read
    const readOneRes = await verifiedAgent.patch(
      `/api/notifications/${replyNotif.id}/read`
    );
    expect(readOneRes.status).toBe(200);
    expect(readOneRes.body.data.isRead).toBe(true);

    // Mark all read
    const readAllRes = await verifiedAgent.patch("/api/notifications/read-all");
    expect(readAllRes.status).toBe(200);

    // Toggle support
    const support1 = await verified2Agent.post(`/api/threads/${threadId}/support`);
    expect(support1.status).toBe(200);
    expect(support1.body.data).toEqual({ supported: true, supportCount: 1 });

    const support2 = await verified2Agent.post(`/api/threads/${threadId}/support`);
    expect(support2.status).toBe(200);
    expect(support2.body.data).toEqual({ supported: false, supportCount: 0 });

    // Toggle bookmark & filter bookmarked=true
    const bm1 = await verified2Agent.post(`/api/threads/${threadId}/bookmark`);
    expect(bm1.status).toBe(200);
    expect(bm1.body.data).toEqual({ bookmarked: true });

    const bmList = await verified2Agent.get("/api/threads?bookmarked=true");
    expect(bmList.status).toBe(200);
    expect(bmList.body.data.items.some((t: { id: string }) => t.id === threadId)).toBe(true);

    // GET /api/threads/:id includes replies
    const detailRes = await verified2Agent.get(`/api/threads/${threadId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.isBookmarked).toBe(true);
    expect(detailRes.body.data.replies.length).toBe(1);

    // Non-reply-author non-admin cannot delete reply (403)
    const forbidDelReply = await verifiedAgent.delete(
      `/api/threads/${threadId}/replies/${replyId}`
    );
    expect(forbidDelReply.status).toBe(403);

    // Reply author deletes reply
    const delReply = await verified2Agent.delete(
      `/api/threads/${threadId}/replies/${replyId}`
    );
    expect(delReply.status).toBe(200);

    // Author deletes thread
    const delThread = await verifiedAgent.delete(`/api/threads/${threadId}`);
    expect(delThread.status).toBe(200);
  });

  it("Events CRUD & RSVP enforce verification/ownership RBAC", async () => {
    // Unverified non-admin cannot create event (403)
    const forbidCreate = await unverifiedAgent.post("/api/events").send({
      title: "Event Tanpa Verifikasi",
      description: "Deskripsi kegiatan yang tidak boleh lolos tanpa verifikasi.",
      format: "Daring",
      location: "Zoom",
      eventDate: "2026-11-10T10:00:00+07:00",
    });
    expect(forbidCreate.status).toBe(403);

    // Verified user creates event -> starts PENDING, hidden from others until approved
    const createRes = await verifiedAgent.post("/api/events").send({
      title: "Workshop Automated Testing Backend",
      description: "Belajar menulis integration test dengan Vitest dan Supertest.",
      format: "Hibrida",
      location: "Gedung B Widyatama & Zoom",
      eventDate: "2026-11-15T14:00:00+07:00",
    });
    expect(createRes.status).toBe(201);
    const eventId = createRes.body.data.id as string;
    createdEventIds.push(eventId);
    expect(createRes.body.data.moderationStatus).toBe("PENDING");

    // Hidden from public GET /api/events and other user GET /api/events/:id
    expect((await verified2Agent.get(`/api/events/${eventId}`)).status).toBe(404);
    const mineEvents = await verifiedAgent.get("/api/events?mine=true");
    expect(mineEvents.status).toBe(200);
    expect(mineEvents.body.data.some((e: { id: string }) => e.id === eventId)).toBe(true);

    // Admin approves event via /api/admin/moderation/events/:id
    const modEventApprove = await adminAgent
      .post(`/api/admin/moderation/events/${eventId}`)
      .send({ moderationStatus: "APPROVED" });
    expect(modEventApprove.status).toBe(200);

    // Detail endpoint GET /api/events/:id now works
    const eventDetail = await verified2Agent.get(`/api/events/${eventId}`);
    expect(eventDetail.status).toBe(200);
    expect(eventDetail.body.data.commentCount).toBe(0);

    // RSVP toggle
    const rsvp1 = await verified2Agent.post(`/api/events/${eventId}/rsvp`);
    expect(rsvp1.status).toBe(200);
    expect(rsvp1.body.data.attending).toBe(true);
    expect(rsvp1.body.data.attendeeCount).toBe(1);

    // List events shows attendeeCount & isAttending
    const listRes = await verified2Agent.get("/api/events");
    expect(listRes.status).toBe(200);
    const found = listRes.body.data.find((e: { id: string }) => e.id === eventId);
    expect(found).toBeDefined();
    expect(found.attendeeCount).toBe(1);
    expect(found.isAttending).toBe(true);
    expect(found.isRsvped).toBe(true);

    // Non-creator cannot update/delete (403)
    const forbidUpdate = await verified2Agent
      .patch(`/api/events/${eventId}`)
      .send({ location: "Lokasi Ilegal" });
    expect(forbidUpdate.status).toBe(403);

    // Creator deletes event
    const delRes = await verifiedAgent.delete(`/api/events/${eventId}`);
    expect(delRes.status).toBe(200);
  });

  it("Jobs and Announcements CRUD enforce RBAC and filters", async () => {
    // Create job -> starts PENDING, hidden until approved, visible in ?mine=true
    const jobRes = await verifiedAgent.post("/api/jobs").send({
      roleTitle: "Backend Integration Engineer",
      company: "PT Inovasi Digital",
      workMode: "Remote",
      location: "Bandung",
      description: "Membangun layanan API Express dan PostgreSQL yang andal.",
      applicationUrl: "https://example.com/careers",
    });
    expect(jobRes.status).toBe(201);
    const jobId = jobRes.body.data.id as string;
    createdJobIds.push(jobId);
    expect(jobRes.body.data.moderationStatus).toBe("PENDING");

    expect((await verified2Agent.get(`/api/jobs/${jobId}`)).status).toBe(404);
    const mineJobs = await verifiedAgent.get("/api/jobs?mine=true");
    expect(mineJobs.body.data.items.some((j: { id: string }) => j.id === jobId)).toBe(true);

    const modJobApprove = await adminAgent
      .post(`/api/admin/moderation/jobs/${jobId}`)
      .send({ moderationStatus: "APPROVED" });
    expect(modJobApprove.status).toBe(200);

    const jobDetail = await verified2Agent.get(`/api/jobs/${jobId}`);
    expect(jobDetail.status).toBe(200);
    expect(jobDetail.body.data.commentCount).toBe(0);

    const listJobs = await verifiedAgent.get("/api/jobs?workMode=Remote&limit=5");
    expect(listJobs.status).toBe(200);
    expect(listJobs.body.data.items.some((j: { id: string }) => j.id === jobId)).toBe(true);

    const forbidDelJob = await verified2Agent.delete(`/api/jobs/${jobId}`);
    expect(forbidDelJob.status).toBe(403);

    const delJob = await verifiedAgent.delete(`/api/jobs/${jobId}`);
    expect(delJob.status).toBe(200);

    // Non-admin cannot create announcement (403)
    const forbidAnn = await verifiedAgent.post("/api/announcements").send({
      title: "Pengumuman Ilegal",
      category: "Umum",
      body: "Pengguna biasa tidak boleh menerbitkan pengumuman resmi.",
    });
    expect(forbidAnn.status).toBe(403);

    // Admin creates, updates, lists, deletes announcement
    const annRes = await adminAgent.post("/api/announcements").send({
      title: "Pengumuman Uji Coba Sistem",
      category: "Akademik",
      body: "Ini adalah pengumuman resmi sementara untuk pengujian integrasi.",
      isPinned: true,
    });
    expect(annRes.status).toBe(201);
    const annId = annRes.body.data.id as string;
    createdAnnouncementIds.push(annId);

    const listAnn = await verifiedAgent.get("/api/announcements?category=Akademik&limit=5");
    expect(listAnn.status).toBe(200);
    expect(listAnn.body.data.items.some((a: { id: string }) => a.id === annId)).toBe(true);

    const patchAnn = await adminAgent.patch(`/api/announcements/${annId}`).send({
      isPinned: false,
    });
    expect(patchAnn.status).toBe(200);
    expect(patchAnn.body.data.isPinned).toBe(false);

    const delAnn = await adminAgent.delete(`/api/announcements/${annId}`);
    expect(delAnn.status).toBe(200);
  });

  it("Admin endpoints enforce 403 RBAC, review verifications, stream KTM doc, manage registry & export CSV/XLSX", async () => {
    // Non-admin blocked from admin endpoints (403)
    const nonAdminStats = await verifiedAgent.get("/api/admin/stats");
    expect(nonAdminStats.status).toBe(403);

    const nonAdminExport = await verifiedAgent.get("/api/admin/export/users?format=csv");
    expect(nonAdminExport.status).toBe(403);

    // Admin stats
    const statsRes = await adminAgent.get("/api/admin/stats");
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.totalUsers).toBeGreaterThanOrEqual(7);
    expect(typeof statsRes.body.data.pendingVerifications).toBe("number");
    expect(typeof statsRes.body.data.totalThreads).toBe("number");

    // Unverified user uploads KTM document
    const uploadRes = await unverifiedAgent
      .post("/api/users/me/verification-document")
      .attach("verificationDocument", Buffer.from("fake-png-bytes"), {
        filename: "ktm-test.png",
        contentType: "image/png",
      });
    expect(uploadRes.status).toBe(200);
    uploadedDocPath = uploadRes.body.data.user.verificationDocPath;

    // Document access: forbidden for unrelated user (403), allowed for owner & admin (200)
    const docForbid = await verifiedAgent.get(
      `/api/admin/verifications/${unverifiedUserId}/document`
    );
    expect(docForbid.status).toBe(403);

    const docOwner = await unverifiedAgent.get(
      `/api/admin/verifications/${unverifiedUserId}/document`
    );
    expect(docOwner.status).toBe(200);
    expect(docOwner.headers["content-type"]).toContain("image/png");

    const docAdmin = await adminAgent.get(
      `/api/admin/verifications/${unverifiedUserId}/document`
    );
    expect(docAdmin.status).toBe(200);

    // Verification review: REJECT then APPROVE creates Notification
    const rejectRes = await adminAgent
      .post(`/api/admin/verifications/${unverifiedUserId}/review`)
      .send({ decision: "REJECT", note: "Foto KTM buram." });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.user.verificationStatus).toBe("REJECTED");
    expect(rejectRes.body.data.user.isVerified).toBe(false);

    const approveRes = await adminAgent
      .post(`/api/admin/verifications/${unverifiedUserId}/review`)
      .send({ decision: "APPROVE", note: "Sesuai data." });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.user.verificationStatus).toBe("APPROVED");
    expect(approveRes.body.data.user.isVerified).toBe(true);

    const uvNotifs = await unverifiedAgent.get("/api/notifications");
    expect(uvNotifs.status).toBe(200);
    expect(uvNotifs.body.data.items.length).toBeGreaterThanOrEqual(2);

    // Admin Users CRUD + unlockAccount + forbid self-delete
    const createdUserRes = await adminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[2],
      email: TEST_EMAILS[2],
      fullName: "Admin Created User",
      password: "Password#123",
      cohortYear: 2021,
      academicStatus: "ALUMNI",
      isVerified: true,
    });
    expect(createdUserRes.status).toBe(201);
    adminCreatedUserId = createdUserRes.body.data.user.id;
    expect(createdUserRes.body.data.user.emailVerifiedAt).toBeTruthy();

    // Simulate lock and unlock via PATCH
    await prisma.user.update({
      where: { id: adminCreatedUserId },
      data: {
        failedLoginAttempts: 5,
        lockedUntil: new Date(Date.now() + 60_000),
      },
    });
    const unlockRes = await adminAgent
      .patch(`/api/admin/users/${adminCreatedUserId}`)
      .send({ unlockAccount: true, roleTitle: "Data Analyst" });
    expect(unlockRes.status).toBe(200);
    expect(unlockRes.body.data.user.roleTitle).toBe("Data Analyst");

    const lockedUserInDb = await prisma.user.findUnique({
      where: { id: adminCreatedUserId },
    });
    expect(lockedUserInDb?.failedLoginAttempts).toBe(0);
    expect(lockedUserInDb?.lockedUntil).toBeNull();

    // Forbid deleting self
    const meAdmin = await adminAgent.get("/api/auth/me");
    const selfDel = await adminAgent.delete(
      `/api/admin/users/${meAdmin.body.data.user.id}`
    );
    expect(selfDel.status).toBe(400);

    // Delete created user
    const delUserRes = await adminAgent.delete(
      `/api/admin/users/${adminCreatedUserId}`
    );
    expect(delUserRes.status).toBe(200);

    // AcademicRegistry CRUD
    const regCreate = await adminAgent.post("/api/admin/registry").send({
      nim: TEST_REGISTRY_NIM,
      fullName: "Mahasiswa Registry Test",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2024,
      academicStatus: "STUDENT",
    });
    expect(regCreate.status).toBe(201);
    const regId = regCreate.body.data.id as string;
    createdRegistryIds.push(regId);

    const regList = await adminAgent.get(`/api/admin/registry?search=${TEST_REGISTRY_NIM}`);
    expect(regList.status).toBe(200);
    expect(regList.body.data.items.length).toBe(1);

    const regDel = await adminAgent.delete(`/api/admin/registry/${regId}`);
    expect(regDel.status).toBe(200);

    // CSV export
    const csvRes = await adminAgent.get(
      "/api/admin/export/users?format=csv&search=Raka"
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers["content-type"]).toContain("text/csv");
    expect(csvRes.headers["content-disposition"]).toContain("data-alumni-si.csv");
    expect(csvRes.text.startsWith("\uFEFF")).toBe(true);
    expect(csvRes.text).toContain(
      "NIM,Nama Lengkap,Email,Status Akademik,Angkatan,Tahun Lulus,Universitas,Fakultas,Program Studi,Konsentrasi,Peran,Status Verifikasi,Email Terverifikasi,Status Akun,Jabatan,Perusahaan,Kota"
    );
    expect(csvRes.text).toContain("Raka Pradipta");

    // XLSX export
    const xlsxRes = await adminAgent
      .get("/api/admin/export/users?format=xlsx&search=Raka")
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(xlsxRes.headers["content-disposition"]).toContain("data-alumni-si.xlsx");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.body);
    const sheet = wb.worksheets[0];
    expect(sheet).toBeDefined();
    expect(sheet.getRow(1).getCell(1).value).toBe("NIM");
    expect(sheet.getRow(1).getCell(2).value).toBe("Nama Lengkap");
    expect(sheet.getRow(1).font?.bold).toBe(true);
    expect(sheet.rowCount).toBeGreaterThanOrEqual(2);
  });

  it("Supports detail endpoints, thread/event moderation queues, nested YouTube-style comments/replies, likes, edit, pin & delete cascade", async () => {
    const catsRes = await verifiedAgent.get("/api/categories");
    const firstCat = catsRes.body.data[0];

    // 1. Create PENDING thread & event -> verify admin overview counts & moderation queues + REJECTED flow
    const pendingThreadRes = await verifiedAgent.post("/api/threads").send({
      title: "Utas Pending Untuk Moderasi Admin Detail",
      categoryId: firstCat.id,
      body: "Konten utas yang dibuat oleh anggota terverifikasi untuk menguji antrean moderasi dan komentar bersarang.",
    });
    expect(pendingThreadRes.status).toBe(201);
    const threadId = pendingThreadRes.body.data.id as string;
    createdThreadIds.push(threadId);
    expect(pendingThreadRes.body.data.moderationStatus).toBe("PENDING");

    const pendingEventRes = await verifiedAgent.post("/api/events").send({
      title: "Kegiatan Pending Moderasi Test",
      description: "Agenda alumni untuk pengujian moderasi kegiatan dan komentar.",
      format: "Daring",
      location: "Google Meet",
      eventDate: "2026-12-20T15:00:00+07:00",
    });
    expect(pendingEventRes.status).toBe(201);
    const eventId = pendingEventRes.body.data.id as string;
    createdEventIds.push(eventId);
    expect(pendingEventRes.body.data.moderationStatus).toBe("PENDING");

    const overviewRes = await adminAgent.get("/api/admin/overview?period=30d");
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.pendingCounts.pendingThreads).toBeGreaterThanOrEqual(1);
    expect(overviewRes.body.data.pendingCounts.pendingEvents).toBeGreaterThanOrEqual(1);

    const modThreadsQueue = await adminAgent.get(
      "/api/admin/moderation/threads?moderationStatus=PENDING"
    );
    expect(modThreadsQueue.status).toBe(200);
    expect(
      modThreadsQueue.body.data.items.some((t: { id: string }) => t.id === threadId)
    ).toBe(true);

    const modEventsQueue = await adminAgent.get(
      "/api/admin/moderation/events?moderationStatus=PENDING"
    );
    expect(modEventsQueue.status).toBe(200);
    expect(
      modEventsQueue.body.data.items.some((e: { id: string }) => e.id === eventId)
    ).toBe(true);

    // Reject event first, verify hidden from public, then approve thread & event
    const rejectEvent = await adminAgent
      .post(`/api/admin/moderation/events/${eventId}`)
      .send({ moderationStatus: "REJECTED", moderationNote: "Jadwal bentrok." });
    expect(rejectEvent.status).toBe(200);
    expect(rejectEvent.body.data.moderationStatus).toBe("REJECTED");
    expect((await verified2Agent.get(`/api/events/${eventId}`)).status).toBe(404);

    await adminAgent
      .post(`/api/admin/moderation/threads/${threadId}`)
      .send({ moderationStatus: "APPROVED" });
    await adminAgent
      .post(`/api/admin/moderation/events/${eventId}`)
      .send({ moderationStatus: "APPROVED" });

    // 2. Thread nested replies (1-level flattening), likes toggle, popular sort, edit (isEdited), pin & cascade delete
    const r1 = await verifiedAgent
      .post(`/api/threads/${threadId}/replies`)
      .send({ content: "Komentar utama pertama (kurang populer)" });
    expect(r1.status).toBe(201);
    const r1Id = r1.body.data.id as string;

    const r2 = await verified2Agent
      .post(`/api/threads/${threadId}/replies`)
      .send({ content: "Komentar utama kedua (lebih populer)" });
    expect(r2.status).toBe(201);
    const r2Id = r2.body.data.id as string;

    // Nested reply under r1 -> child1
    const child1 = await verified2Agent
      .post(`/api/threads/${threadId}/replies`)
      .send({ content: "Balasan anak tingkat 1", parentId: r1Id });
    expect(child1.status).toBe(201);
    expect(child1.body.data.parentId).toBe(r1Id);
    const child1Id = child1.body.data.id as string;

    // Replying to child1 flattens parentId to r1Id!
    const child2 = await verifiedAgent
      .post(`/api/threads/${threadId}/replies`)
      .send({ content: "Balasan ke anak diratakan ke induk", parentId: child1Id });
    expect(child2.status).toBe(201);
    expect(child2.body.data.parentId).toBe(r1Id);

    // Like r2 so it sorts first under sort=popular
    const likeR2 = await verifiedAgent.post(
      `/api/threads/${threadId}/replies/${r2Id}/like`
    );
    expect(likeR2.status).toBe(200);
    expect(likeR2.body.data).toEqual({ replyId: r2Id, liked: true, likeCount: 1 });

    const popularReplies = await verifiedAgent.get(
      `/api/threads/${threadId}/replies?sort=popular`
    );
    expect(popularReplies.status).toBe(200);
    expect(popularReplies.body.data.totalCount).toBe(4);
    expect(popularReplies.body.data.items[0].id).toBe(r2Id);

    // Admin pins r1 -> r1 now sorts first even under popular!
    expect(
      (
        await verifiedAgent
          .patch(`/api/threads/${threadId}/replies/${r1Id}`)
          .send({ isPinned: true })
      ).status
    ).toBe(403);
    expect(
      (
        await adminAgent
          .patch(`/api/threads/${threadId}/replies/${child1Id}`)
          .send({ isPinned: true })
      ).status
    ).toBe(400);

    const pinR1 = await adminAgent
      .patch(`/api/threads/${threadId}/replies/${r1Id}`)
      .send({ isPinned: true });
    expect(pinR1.status).toBe(200);
    expect(pinR1.body.data.isPinned).toBe(true);

    const pinnedFirst = await verifiedAgent.get(
      `/api/threads/${threadId}/replies?sort=popular`
    );
    expect(pinnedFirst.body.data.items[0].id).toBe(r1Id);
    expect(pinnedFirst.body.data.items[0].replies.length).toBe(2);

    // Edit r2 after > 1s or verify PATCH content updates & enforces owner RBAC
    expect(
      (
        await verifiedAgent
          .patch(`/api/threads/${threadId}/replies/${r2Id}`)
          .send({ content: "Bajak komentar orang" })
      ).status
    ).toBe(403);
    const editR2 = await verified2Agent
      .patch(`/api/threads/${threadId}/replies/${r2Id}`)
      .send({ content: "Komentar utama kedua (diedit)" });
    expect(editR2.status).toBe(200);
    expect(editR2.body.data.content).toBe("Komentar utama kedua (diedit)");

    // Delete r1 cascades child1 & child2 -> totalCount becomes 1
    expect(
      (await verifiedAgent.delete(`/api/threads/${threadId}/replies/${r1Id}`)).status
    ).toBe(200);
    const afterCascade = await verifiedAgent.get(
      `/api/threads/${threadId}/replies?sort=latest`
    );
    expect(afterCascade.body.data.totalCount).toBe(1);

    // 3. Announcement detail + Unified /api/comments on ANNOUNCEMENT & EVENT (nested + likes + edit + pin + delete + commentCount)
    const annRes = await adminAgent.post("/api/announcements").send({
      title: "Pengumuman Detail & Komentar Test",
      category: "Umum",
      body: "Pengumuman resmi untuk menguji detail dan komentar bergaya YouTube.",
    });
    expect(annRes.status).toBe(201);
    const annId = annRes.body.data.id as string;
    createdAnnouncementIds.push(annId);

    const annDetail0 = await verifiedAgent.get(`/api/announcements/${annId}`);
    expect(annDetail0.status).toBe(200);
    expect(annDetail0.body.data.commentCount).toBe(0);

    const c1 = await verifiedAgent.post("/api/comments").send({
      targetType: "ANNOUNCEMENT",
      targetId: annId,
      content: "Komentar pertama pada pengumuman",
    });
    expect(c1.status).toBe(201);
    const c1Id = c1.body.data.id as string;

    const c2 = await verified2Agent.post("/api/comments").send({
      targetType: "ANNOUNCEMENT",
      targetId: annId,
      content: "Komentar kedua pada pengumuman",
    });
    expect(c2.status).toBe(201);
    const c2Id = c2.body.data.id as string;

    const cReply = await verified2Agent.post("/api/comments").send({
      targetType: "ANNOUNCEMENT",
      targetId: annId,
      content: "Balasan di bawah c1",
      parentId: c1Id,
    });
    expect(cReply.status).toBe(201);
    const cReplyId = cReply.body.data.id as string;

    // 2nd level reply flattens to c1Id
    const cReply2 = await verifiedAgent.post("/api/comments").send({
      targetType: "ANNOUNCEMENT",
      targetId: annId,
      content: "Balasan tingkat 2 diratakan ke c1",
      parentId: cReplyId,
    });
    expect(cReply2.status).toBe(201);
    expect(cReply2.body.data.parentId).toBe(c1Id);

    // Like c2 -> sorts first under popular
    const likeC2 = await verifiedAgent.post(`/api/comments/${c2Id}/like`);
    expect(likeC2.status).toBe(200);
    expect(likeC2.body.data).toEqual({ commentId: c2Id, liked: true, likeCount: 1 });

    const annComments = await verifiedAgent.get(
      `/api/comments?targetType=ANNOUNCEMENT&targetId=${annId}&sort=popular`
    );
    expect(annComments.status).toBe(200);
    expect(annComments.body.data.totalCount).toBe(4);
    expect(annComments.body.data.items[0].id).toBe(c2Id);

    // Detail endpoint reflects commentCount=4
    const annDetail4 = await verifiedAgent.get(`/api/announcements/${annId}`);
    expect(annDetail4.body.data.commentCount).toBe(4);

    // Pin c1, edit c2, delete c1 cascade
    await adminAgent.patch(`/api/comments/${c1Id}`).send({ isPinned: true });
    await verified2Agent
      .patch(`/api/comments/${c2Id}`)
      .send({ content: "Komentar kedua (diedit)" });

    // Non-author cannot delete c2
    expect((await verifiedAgent.delete(`/api/comments/${c2Id}`)).status).toBe(403);

    // Delete c1 cascades its 2 nested replies
    expect((await verifiedAgent.delete(`/api/comments/${c1Id}`)).status).toBe(200);
    const annCommentsAfter = await verifiedAgent.get(
      `/api/comments?targetType=ANNOUNCEMENT&targetId=${annId}&sort=latest`
    );
    expect(annCommentsAfter.body.data.totalCount).toBe(1);

    // Event comment also increments event commentCount
    const evComment = await verified2Agent.post("/api/comments").send({
      targetType: "EVENT",
      targetId: eventId,
      content: "Saya siap hadir di acara ini!",
    });
    expect(evComment.status).toBe(201);
    const evDetail = await verifiedAgent.get(`/api/events/${eventId}`);
    expect(evDetail.body.data.commentCount).toBe(1);
  });
});
