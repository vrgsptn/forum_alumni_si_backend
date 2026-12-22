import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import {
  AcademicStatus,
  AccountStatus,
  CommentTargetType,
  Role,
  VerificationStatus,
} from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import { env } from "../src/config/env";

const TEST_PASSWORD = "MediaModUser#2026";
const AUTHOR_EMAIL = "media.author@widyatama.ac.id";
const AUTHOR_NIM = "2499300001";
const PEER_EMAIL = "media.peer@widyatama.ac.id";
const PEER_NIM = "2499300002";
const ADMIN_EMAIL = "admin.si@widyatama.ac.id";
const ADMIN_PASSWORD = "AdminWidyatama#2026";

// Minimal valid 1x1 transparent PNG
const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

const createdAnnouncementIds: string[] = [];
const createdThreadIds: string[] = [];
const createdJobIds: string[] = [];
const createdEventIds: string[] = [];

async function cleanupUploadedMediaForUsers(emails: string[]) {
  const users = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { avatarPath: true, bannerPath: true, verificationDocPath: true },
  });
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
  for (const u of users) {
    for (const storedPath of [u.avatarPath, u.bannerPath, u.verificationDocPath]) {
      if (!storedPath) continue;
      const abs = path.resolve(process.cwd(), storedPath);
      const rel = path.relative(uploadRoot, abs);
      if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
        await fs.promises.unlink(abs).catch(() => undefined);
      }
    }
  }
}

async function cleanup() {
  await cleanupUploadedMediaForUsers([AUTHOR_EMAIL, PEER_EMAIL]);

  if (createdAnnouncementIds.length > 0) {
    await prisma.contentComment.deleteMany({
      where: {
        targetType: CommentTargetType.ANNOUNCEMENT,
        targetId: { in: createdAnnouncementIds },
      },
    });
    await prisma.announcement.deleteMany({
      where: { id: { in: createdAnnouncementIds } },
    });
  }

  if (createdJobIds.length > 0) {
    await prisma.contentComment.deleteMany({
      where: {
        targetType: CommentTargetType.JOB,
        targetId: { in: createdJobIds },
      },
    });
    await prisma.jobPosting.deleteMany({
      where: { id: { in: createdJobIds } },
    });
  }

  if (createdEventIds.length > 0) {
    await prisma.contentComment.deleteMany({
      where: {
        targetType: CommentTargetType.EVENT,
        targetId: { in: createdEventIds },
      },
    });
    await prisma.event.deleteMany({
      where: { id: { in: createdEventIds } },
    });
  }

  if (createdThreadIds.length > 0) {
    await prisma.thread.deleteMany({
      where: { id: { in: createdThreadIds } },
    });
  }

  await prisma.auditLog.deleteMany({
    where: {
      OR: [
        { actorEmail: { in: [AUTHOR_EMAIL, PEER_EMAIL] } },
        {
          targetId: {
            in: [
              ...createdAnnouncementIds,
              ...createdThreadIds,
              ...createdJobIds,
              ...createdEventIds,
            ],
          },
        },
      ],
    },
  });

  await prisma.user.deleteMany({
    where: {
      OR: [
        { email: { in: [AUTHOR_EMAIL, PEER_EMAIL] } },
        { nim: { in: [AUTHOR_NIM, PEER_NIM] } },
      ],
    },
  });
}

describe("Profile Media Auth, Author Avatar Serialization, Moderation Re-submission & Cleanup", () => {
  const authorAgent = request.agent(app);
  const peerAgent = request.agent(app);
  const adminAgent = request.agent(app);

  let authorId = "";
  let categoryId = "";

  beforeAll(async () => {
    await cleanup();

    const category = await prisma.category.findFirstOrThrow();
    categoryId = category.id;

    const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);
    const now = new Date();

    const author = await prisma.user.create({
      data: {
        nim: AUTHOR_NIM,
        email: AUTHOR_EMAIL,
        passwordHash,
        fullName: "Nadia Media Audit",
        cohortYear: 2020,
        graduationYear: 2024,
        academicStatus: AcademicStatus.ALUMNI,
        role: Role.ALUMNI,
        roleTitle: "Product Analyst",
        company: "PT Media Test",
        emailVerifiedAt: now,
        isVerified: true,
        verificationStatus: VerificationStatus.APPROVED,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
      },
    });
    authorId = author.id;

    await prisma.user.create({
      data: {
        nim: PEER_NIM,
        email: PEER_EMAIL,
        passwordHash,
        fullName: "Dimas Peer Audit",
        cohortYear: 2021,
        academicStatus: AcademicStatus.STUDENT,
        role: Role.ALUMNI,
        emailVerifiedAt: now,
        isVerified: true,
        verificationStatus: VerificationStatus.APPROVED,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
      },
    });

    expect(
      (
        await authorAgent
          .post("/api/auth/login")
          .send({ identifier: AUTHOR_EMAIL, password: TEST_PASSWORD })
      ).status
    ).toBe(200);

    expect(
      (
        await peerAgent
          .post("/api/auth/login")
          .send({ identifier: PEER_EMAIL, password: TEST_PASSWORD })
      ).status
    ).toBe(200);

    expect(
      (
        await adminAgent
          .post("/api/auth/login")
          .send({ identifier: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      ).status
    ).toBe(200);
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it("enforces auth on avatar/banner media endpoints, supports upload/delete, and exposes author.avatarUrl in threads and comments", async () => {
    // Reject non-image MIME type
    const badMime = await authorAgent
      .post("/api/users/me/avatar")
      .attach("avatar", Buffer.from("plain text"), {
        filename: "not-image.txt",
        contentType: "text/plain",
      });
    expect(badMime.status).toBe(400);

    // Upload avatar & banner
    const uploadAvatar = await authorAgent
      .post("/api/users/me/avatar")
      .attach("avatar", TINY_PNG_BUFFER, {
        filename: "avatar.png",
        contentType: "image/png",
      });
    expect(uploadAvatar.status).toBe(200);
    const avatarUrl = uploadAvatar.body.data.user.avatarUrl as string;
    expect(avatarUrl).toMatch(new RegExp(`^/api/users/${authorId}/avatar\\?v=`));

    const uploadBanner = await authorAgent
      .post("/api/users/me/banner")
      .attach("banner", TINY_PNG_BUFFER, {
        filename: "banner.png",
        contentType: "image/png",
      });
    expect(uploadBanner.status).toBe(200);
    const bannerUrl = uploadBanner.body.data.user.bannerUrl as string;
    expect(bannerUrl).toMatch(new RegExp(`^/api/users/${authorId}/banner\\?v=`));

    // Unauthenticated GET must return 401
    expect((await request(app).get(`/api/users/${authorId}/avatar`)).status).toBe(401);
    expect((await request(app).get(`/api/users/${authorId}/banner`)).status).toBe(401);

    // Authenticated GET returns 200 with private Cache-Control and image content-type
    const getAvatar = await peerAgent.get(`/api/users/${authorId}/avatar`);
    expect(getAvatar.status).toBe(200);
    expect(getAvatar.headers["content-type"]).toMatch(/^image\/png/);
    expect(getAvatar.headers["cache-control"]).toContain("private");

    const getBanner = await peerAgent.get(`/api/users/${authorId}/banner`);
    expect(getBanner.status).toBe(200);
    expect(getBanner.headers["content-type"]).toMatch(/^image\/png/);
    expect(getBanner.headers["cache-control"]).toContain("private");

    // Thread, reply, and comment serialization include author.avatarUrl
    const threadRes = await authorAgent.post("/api/threads").send({
      title: "Diskusi Menguji Avatar Author pada Serializer",
      categoryId,
      body: "Isi diskusi lengkap untuk memastikan author.avatarUrl ikut terserialisasi dengan baik.",
    });
    expect(threadRes.status).toBe(201);
    const threadId = threadRes.body.data.id as string;
    createdThreadIds.push(threadId);
    expect(threadRes.body.data.author.avatarUrl).toMatch(
      new RegExp(`^/api/users/${authorId}/avatar\\?v=`)
    );

    const approveThread = await adminAgent
      .post(`/api/admin/moderation/threads/${threadId}`)
      .send({ moderationStatus: "APPROVED" });
    expect(approveThread.status).toBe(200);

    const replyRes = await authorAgent
      .post(`/api/threads/${threadId}/replies`)
      .send({ content: "Komentar balasan untuk cek avatarUrl author." });
    expect(replyRes.status).toBe(201);
    expect(replyRes.body.data.author.avatarUrl).toMatch(
      new RegExp(`^/api/users/${authorId}/avatar\\?v=`)
    );

    const annRes = await adminAgent.post("/api/announcements").send({
      title: "Pengumuman Uji Avatar Komentar",
      category: "Umum",
      body: "Pengumuman sementara untuk menguji avatarUrl di komentar konten.",
    });
    expect(annRes.status).toBe(201);
    const annId = annRes.body.data.id as string;
    createdAnnouncementIds.push(annId);

    const commentRes = await authorAgent.post("/api/comments").send({
      targetType: "ANNOUNCEMENT",
      targetId: annId,
      content: "Komentar pada pengumuman dengan avatar author.",
    });
    expect(commentRes.status).toBe(201);
    expect(commentRes.body.data.author.avatarUrl).toMatch(
      new RegExp(`^/api/users/${authorId}/avatar\\?v=`)
    );

    const listCommentsRes = await peerAgent.get(
      `/api/comments?targetType=ANNOUNCEMENT&targetId=${annId}`
    );
    expect(listCommentsRes.status).toBe(200);
    expect(listCommentsRes.body.data.items[0].author.avatarUrl).toMatch(
      new RegExp(`^/api/users/${authorId}/avatar\\?v=`)
    );

    // Delete avatar & banner -> 404 afterward & author.avatarUrl becomes null
    const delAvatar = await authorAgent.delete("/api/users/me/avatar");
    expect(delAvatar.status).toBe(200);
    expect(delAvatar.body.data.user.avatarUrl).toBeNull();

    const delBanner = await authorAgent.delete("/api/users/me/banner");
    expect(delBanner.status).toBe(200);
    expect(delBanner.body.data.user.bannerUrl).toBeNull();

    expect((await peerAgent.get(`/api/users/${authorId}/avatar`)).status).toBe(404);
    expect((await peerAgent.get(`/api/users/${authorId}/banner`)).status).toBe(404);

    const threadAfterDelete = await peerAgent.get(`/api/threads/${threadId}`);
    expect(threadAfterDelete.status).toBe(200);
    expect(threadAfterDelete.body.data.author.avatarUrl).toBeNull();
  });

  it("tracks lastEditedAt/isEdited and resubmits REJECTED threads, jobs, and events to PENDING on owner content edit", async () => {
    // 1. THREAD lifecycle
    const createThread = await authorAgent.post("/api/threads").send({
      title: "Utas Awal Sebelum Moderasi Penolakan",
      categoryId,
      body: "Konten awal utas diskusi yang akan ditolak dulu lalu diperbaiki oleh pemilik.",
    });
    expect(createThread.status).toBe(201);
    const threadId = createThread.body.data.id as string;
    createdThreadIds.push(threadId);
    expect(createThread.body.data.moderationStatus).toBe("PENDING");
    expect(createThread.body.data.isEdited).toBe(false);
    expect(createThread.body.data.lastEditedAt).toBeNull();

    const rejectThread = await adminAgent
      .post(`/api/admin/moderation/threads/${threadId}`)
      .send({
        moderationStatus: "REJECTED",
        moderationNote: "Mohon lengkapi detail pertanyaan.",
      });
    expect(rejectThread.status).toBe(200);
    expect(rejectThread.body.data.moderationStatus).toBe("REJECTED");

    const resubmitThread = await authorAgent
      .patch(`/api/threads/${threadId}`)
      .send({
        body: "Konten utas yang sudah direvisi dengan detail yang jelas agar bisa disetujui admin.",
      });
    expect(resubmitThread.status).toBe(200);
    expect(resubmitThread.body.data.moderationStatus).toBe("PENDING");
    expect(resubmitThread.body.data.moderationNote).toBeNull();
    expect(resubmitThread.body.data.moderatedAt).toBeNull();
    expect(resubmitThread.body.data.isEdited).toBe(true);
    expect(resubmitThread.body.data.lastEditedAt).toBeTruthy();

    // Appears in admin PENDING moderation queue with isEdited=true
    const pendingThreads = await adminAgent.get(
      "/api/admin/moderation/threads?moderationStatus=PENDING"
    );
    expect(pendingThreads.status).toBe(200);
    const queuedThread = pendingThreads.body.data.items.find(
      (item: { id: string }) => item.id === threadId
    );
    expect(queuedThread).toBeTruthy();
    expect(queuedThread.isEdited).toBe(true);

    // Approve thread, then owner edits -> remains APPROVED with isEdited=true
    expect(
      (
        await adminAgent
          .post(`/api/admin/moderation/threads/${threadId}`)
          .send({ moderationStatus: "APPROVED" })
      ).status
    ).toBe(200);

    const editApprovedThread = await authorAgent
      .patch(`/api/threads/${threadId}`)
      .send({ title: "Utas Disetujui dan Diperbarui Pemilik" });
    expect(editApprovedThread.status).toBe(200);
    expect(editApprovedThread.body.data.moderationStatus).toBe("APPROVED");
    expect(editApprovedThread.body.data.isEdited).toBe(true);

    // 2. JOB lifecycle + isActive visibility check
    const createJob = await authorAgent.post("/api/jobs").send({
      roleTitle: "Backend Engineer Intern",
      company: "PT Audit Karier",
      workMode: "Hybrid",
      location: "Bandung",
      description: "Membantu pengembangan API portal alumni berbasis TypeScript dan PostgreSQL.",
    });
    expect(createJob.status).toBe(201);
    const jobId = createJob.body.data.id as string;
    createdJobIds.push(jobId);
    expect(createJob.body.data.moderationStatus).toBe("PENDING");
    expect(createJob.body.data.isEdited).toBe(false);

    const rejectJob = await adminAgent
      .post(`/api/admin/moderation/jobs/${jobId}`)
      .send({
        moderationStatus: "REJECTED",
        moderationNote: "Cantumkan kualifikasi minimal.",
      });
    expect(rejectJob.status).toBe(200);
    expect(rejectJob.body.data.moderationStatus).toBe("REJECTED");
    expect(rejectJob.body.data.isActive).toBe(false);

    // Toggling only isActive must NOT mark content edited or resubmit REJECTED job
    const toggleOnly = await authorAgent
      .patch(`/api/jobs/${jobId}`)
      .send({ isActive: false });
    expect(toggleOnly.status).toBe(200);
    expect(toggleOnly.body.data.moderationStatus).toBe("REJECTED");
    expect(toggleOnly.body.data.isEdited).toBe(false);

    // Content edit on REJECTED job resets to PENDING + isActive: true + clears moderationNote
    const resubmitJob = await authorAgent
      .patch(`/api/jobs/${jobId}`)
      .send({
        description:
          "Kualifikasi: Mahasiswa tingkat akhir / alumni SI, menguasai Node.js, TypeScript, dan SQL.",
      });
    expect(resubmitJob.status).toBe(200);
    expect(resubmitJob.body.data.moderationStatus).toBe("PENDING");
    expect(resubmitJob.body.data.isActive).toBe(true);
    expect(resubmitJob.body.data.moderationNote).toBeNull();
    expect(resubmitJob.body.data.isEdited).toBe(true);
    expect(resubmitJob.body.data.lastEditedAt).toBeTruthy();

    expect(
      (
        await adminAgent
          .post(`/api/admin/moderation/jobs/${jobId}`)
          .send({ moderationStatus: "APPROVED" })
      ).status
    ).toBe(200);

    // Owner edits approved job -> remains APPROVED
    const editApprovedJob = await authorAgent
      .patch(`/api/jobs/${jobId}`)
      .send({ roleTitle: "Backend Engineer Junior" });
    expect(editApprovedJob.status).toBe(200);
    expect(editApprovedJob.body.data.moderationStatus).toBe("APPROVED");
    expect(editApprovedJob.body.data.isEdited).toBe(true);

    // Peer can view approved active job, then gets 404 when owner deactivates it
    expect((await peerAgent.get(`/api/jobs/${jobId}`)).status).toBe(200);
    expect(
      (await authorAgent.patch(`/api/jobs/${jobId}`).send({ isActive: false })).status
    ).toBe(200);
    expect((await peerAgent.get(`/api/jobs/${jobId}`)).status).toBe(404);
    expect(
      (await peerAgent.get(`/api/comments?targetType=JOB&targetId=${jobId}`)).status
    ).toBe(404);
    // Re-activate so cleanup test below can comment on it
    expect(
      (await authorAgent.patch(`/api/jobs/${jobId}`).send({ isActive: true })).status
    ).toBe(200);

    // 3. EVENT lifecycle
    const createEvent = await authorAgent.post("/api/events").send({
      title: "Webinar Arsitektur Sistem Informasi",
      description: "Berbagi pengalaman implementasi ERP dan cloud untuk alumni SI Widyatama.",
      format: "Daring",
      location: "Google Meet",
      eventDate: "2026-10-15T13:00:00.000Z",
    });
    expect(createEvent.status).toBe(201);
    const eventId = createEvent.body.data.id as string;
    createdEventIds.push(eventId);
    expect(createEvent.body.data.moderationStatus).toBe("PENDING");
    expect(createEvent.body.data.isEdited).toBe(false);

    const rejectEvent = await adminAgent
      .post(`/api/admin/moderation/events/${eventId}`)
      .send({
        moderationStatus: "REJECTED",
        moderationNote: "Tambahkan nama pembicara.",
      });
    expect(rejectEvent.status).toBe(200);
    expect(rejectEvent.body.data.moderationStatus).toBe("REJECTED");

    const resubmitEvent = await authorAgent
      .patch(`/api/events/${eventId}`)
      .send({
        description:
          "Pembicara: Alumni SI 2016. Membahas arsitektur ERP modern dan manajemen proyek TI.",
      });
    expect(resubmitEvent.status).toBe(200);
    expect(resubmitEvent.body.data.moderationStatus).toBe("PENDING");
    expect(resubmitEvent.body.data.moderationNote).toBeNull();
    expect(resubmitEvent.body.data.moderatedAt).toBeNull();
    expect(resubmitEvent.body.data.isEdited).toBe(true);
    expect(resubmitEvent.body.data.lastEditedAt).toBeTruthy();

    expect(
      (
        await adminAgent
          .post(`/api/admin/moderation/events/${eventId}`)
          .send({ moderationStatus: "APPROVED" })
      ).status
    ).toBe(200);

    const editApprovedEvent = await authorAgent
      .patch(`/api/events/${eventId}`)
      .send({ location: "Zoom Meeting (Link H-1)" });
    expect(editApprovedEvent.status).toBe(200);
    expect(editApprovedEvent.body.data.moderationStatus).toBe("APPROVED");
    expect(editApprovedEvent.body.data.isEdited).toBe(true);

    // 4. Polymorphic ContentComment cascade cleanup on delete (Job, Event, Announcement)
    expect(
      (
        await peerAgent.post("/api/comments").send({
          targetType: "JOB",
          targetId: jobId,
          content: "Komentar sebelum lowongan dihapus.",
        })
      ).status
    ).toBe(201);

    expect(
      (
        await peerAgent.post("/api/comments").send({
          targetType: "EVENT",
          targetId: eventId,
          content: "Komentar sebelum acara dihapus.",
        })
      ).status
    ).toBe(201);

    const tempAnn = await adminAgent.post("/api/announcements").send({
      title: "Pengumuman Sementara untuk Uji Cascade Komentar",
      category: "Umum",
      body: "Pengumuman ini akan dihapus beserta seluruh komentarnya.",
    });
    expect(tempAnn.status).toBe(201);
    const tempAnnId = tempAnn.body.data.id as string;
    createdAnnouncementIds.push(tempAnnId);

    expect(
      (
        await peerAgent.post("/api/comments").send({
          targetType: "ANNOUNCEMENT",
          targetId: tempAnnId,
          content: "Komentar sebelum pengumuman dihapus.",
        })
      ).status
    ).toBe(201);

    // Delete parent entities and verify zero orphaned comments remain
    expect((await authorAgent.delete(`/api/jobs/${jobId}`)).status).toBe(200);
    expect((await authorAgent.delete(`/api/events/${eventId}`)).status).toBe(200);
    expect((await adminAgent.delete(`/api/announcements/${tempAnnId}`)).status).toBe(200);

    const [orphanJobComments, orphanEventComments, orphanAnnComments] =
      await Promise.all([
        prisma.contentComment.count({
          where: { targetType: CommentTargetType.JOB, targetId: jobId },
        }),
        prisma.contentComment.count({
          where: { targetType: CommentTargetType.EVENT, targetId: eventId },
        }),
        prisma.contentComment.count({
          where: { targetType: CommentTargetType.ANNOUNCEMENT, targetId: tempAnnId },
        }),
      ]);

    expect(orphanJobComments).toBe(0);
    expect(orphanEventComments).toBe(0);
    expect(orphanAnnComments).toBe(0);
  });
});
