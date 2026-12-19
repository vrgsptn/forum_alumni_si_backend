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
      await prisma.announcement
        .deleteMany({ where: { id: { in: createdAnnouncementIds } } })
        .catch(() => undefined);
    }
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

    // Create thread
    const createRes = await verifiedAgent.post("/api/threads").send({
      title: "Diskusi Integrasi Arsitektur Backend Forum Alumni",
      categoryId: firstCat.id,
      body: "Ini adalah konten diskusi integrasi untuk menguji pembuatan utas, balasan, dukungan, dan bookmark di PostgreSQL.",
    });
    expect(createRes.status).toBe(201);
    const threadId = createRes.body.data.id as string;
    createdThreadIds.push(threadId);
    expect(createRes.body.data.author.fullName).toBe("Test Alumni Verified");
    expect(createRes.body.data.author.initials).toBe("TV");
    expect(JSON.stringify(createRes.body)).not.toContain("passwordHash");

    // Filter by category slug & search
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

    // Verified user creates event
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
    // Create job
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
});
