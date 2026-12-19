import bcrypt from "bcryptjs";
import {
  AcademicStatus,
  AccountStatus,
  ModerationStatus,
  Role,
  VerificationStatus,
} from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";

const TEST_PASSWORD = "PortfolioUser#2026";
const OWNER_EMAIL = "portfolio.owner@widyatama.ac.id";
const OWNER_NIM = "2488000001";
const VIEWER_EMAIL = "portfolio.viewer@widyatama.ac.id";
const VIEWER_NIM = "2488000002";
const UNVERIFIED_EMAIL = "portfolio.unverified@widyatama.ac.id";
const UNVERIFIED_NIM = "2488000003";
const ADMIN_EMAIL = "admin.si@widyatama.ac.id";
const ADMIN_PASSWORD = "AdminWidyatama#2026";

async function cleanup() {
  await prisma.user.deleteMany({
    where: {
      OR: [
        { email: { in: [OWNER_EMAIL, VIEWER_EMAIL, UNVERIFIED_EMAIL] } },
        { nim: { in: [OWNER_NIM, VIEWER_NIM, UNVERIFIED_NIM] } },
      ],
    },
  });
}

describe("LinkedIn-style Alumni Profile Portfolio & Public Profile API", () => {
  const ownerAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const unverifiedAgent = request.agent(app);
  const adminAgent = request.agent(app);

  let ownerId = "";
  let categoryId = "";

  let socialLinkId = "";
  let certificateId = "";
  let pastExperienceId = "";
  let currentExperienceId = "";
  let skillIdToDelete = "";

  beforeAll(async () => {
    await cleanup();

    const category = await prisma.category.findFirstOrThrow();
    categoryId = category.id;

    const passwordHash = await bcrypt.hash(TEST_PASSWORD, 10);
    const now = new Date();

    const owner = await prisma.user.create({
      data: {
        nim: OWNER_NIM,
        email: OWNER_EMAIL,
        passwordHash,
        fullName: "Rendra Portfolio",
        cohortYear: 2019,
        graduationYear: 2023,
        academicStatus: AcademicStatus.ALUMNI,
        role: Role.ALUMNI,
        roleTitle: "Software Engineer",
        company: "PT Alumni Test",
        phone: "+6281234567890",
        city: "Bandung",
        emailVerifiedAt: now,
        isVerified: true,
        verificationStatus: VerificationStatus.APPROVED,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
        isVisibleInDirectory: true,
        showEmailInDirectory: false,
        showPhoneInDirectory: false,
      },
    });
    ownerId = owner.id;

    await prisma.user.create({
      data: {
        nim: VIEWER_NIM,
        email: VIEWER_EMAIL,
        passwordHash,
        fullName: "Verified Viewer",
        cohortYear: 2018,
        graduationYear: 2022,
        academicStatus: AcademicStatus.ALUMNI,
        role: Role.ALUMNI,
        emailVerifiedAt: now,
        isVerified: true,
        verificationStatus: VerificationStatus.APPROVED,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
        isVisibleInDirectory: true,
      },
    });

    await prisma.user.create({
      data: {
        nim: UNVERIFIED_NIM,
        email: UNVERIFIED_EMAIL,
        passwordHash,
        fullName: "Unverified Viewer",
        cohortYear: 2024,
        academicStatus: AcademicStatus.STUDENT,
        role: Role.ALUMNI,
        emailVerifiedAt: now,
        isVerified: false,
        verificationStatus: VerificationStatus.PENDING,
        accountStatus: AccountStatus.ACTIVE,
        isActive: true,
        isVisibleInDirectory: true,
      },
    });

    // Seed APPROVED and PENDING threads, jobs, events for owner
    await prisma.thread.createMany({
      data: [
        {
          authorId: ownerId,
          categoryId,
          title: "Approved Thread Portfolio Test",
          body: "Isi thread yang disetujui.",
          moderationStatus: ModerationStatus.APPROVED,
        },
        {
          authorId: ownerId,
          categoryId,
          title: "Pending Thread Portfolio Test",
          body: "Isi thread yang masih menunggu moderasi.",
          moderationStatus: ModerationStatus.PENDING,
        },
      ],
    });

    await prisma.jobPosting.createMany({
      data: [
        {
          referrerId: ownerId,
          roleTitle: "Approved Job Portfolio Test",
          company: "PT Sukses",
          workMode: "Remote",
          location: "Jakarta",
          description: "Lowongan disetujui dan aktif.",
          isActive: true,
          moderationStatus: ModerationStatus.APPROVED,
        },
        {
          referrerId: ownerId,
          roleTitle: "Pending Job Portfolio Test",
          company: "PT Pending",
          workMode: "Onsite",
          location: "Bandung",
          description: "Lowongan menunggu moderasi.",
          isActive: true,
          moderationStatus: ModerationStatus.PENDING,
        },
        {
          referrerId: ownerId,
          roleTitle: "Inactive Job Portfolio Test",
          company: "PT Lama",
          workMode: "Hybrid",
          location: "Bandung",
          description: "Lowongan sudah ditutup.",
          isActive: false,
          moderationStatus: ModerationStatus.APPROVED,
        },
      ],
    });

    await prisma.event.createMany({
      data: [
        {
          creatorId: ownerId,
          title: "Approved Event Portfolio Test",
          description: "Agenda yang disetujui.",
          format: "Daring",
          location: "Zoom",
          eventDate: new Date("2026-11-01T10:00:00Z"),
          moderationStatus: ModerationStatus.APPROVED,
        },
        {
          creatorId: ownerId,
          title: "Pending Event Portfolio Test",
          description: "Agenda menunggu moderasi.",
          format: "Luring",
          location: "Bandung",
          eventDate: new Date("2026-12-01T10:00:00Z"),
          moderationStatus: ModerationStatus.PENDING,
        },
      ],
    });

    const ownerLogin = await ownerAgent
      .post("/api/auth/login")
      .send({ identifier: OWNER_EMAIL, password: TEST_PASSWORD });
    expect(ownerLogin.status).toBe(200);

    const viewerLogin = await viewerAgent
      .post("/api/auth/login")
      .send({ identifier: VIEWER_EMAIL, password: TEST_PASSWORD });
    expect(viewerLogin.status).toBe(200);

    const unverifiedLogin = await unverifiedAgent
      .post("/api/auth/login")
      .send({ identifier: UNVERIFIED_EMAIL, password: TEST_PASSWORD });
    expect(unverifiedLogin.status).toBe(200);

    const adminLogin = await adminAgent
      .post("/api/auth/login")
      .send({ identifier: ADMIN_EMAIL, password: ADMIN_PASSWORD });
    expect(adminLogin.status).toBe(200);
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  // -------------------------------------------------------------------------
  // Headline via PATCH /api/users/me
  // -------------------------------------------------------------------------
  it("PATCH /api/users/me updates and returns headline", async () => {
    const headline = "Senior Systems Analyst | AWS CCP | SI Widyatama '19";
    const res = await ownerAgent.patch("/api/users/me").send({ headline });
    expect(res.status).toBe(200);
    expect(res.body.data.user.headline).toBe(headline);

    const meRes = await ownerAgent.get("/api/users/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.headline).toBe(headline);
  });

  // -------------------------------------------------------------------------
  // Social Links CRUD
  // -------------------------------------------------------------------------
  it("Social links CRUD validates URLs and enforces ownership", async () => {
    // Reject javascript: URL
    const badUrl = await ownerAgent.post("/api/users/me/social-links").send({
      platform: "WEBSITE",
      label: "XSS",
      url: "javascript:alert(1)",
    });
    expect(badUrl.status).toBe(400);

    // Reject data: URL
    const dataUrl = await ownerAgent.post("/api/users/me/social-links").send({
      platform: "WEBSITE",
      label: "Data URI",
      url: "data:text/html,<script>alert(1)</script>",
    });
    expect(dataUrl.status).toBe(400);

    // Create multiple including new enum values
    const link1 = await ownerAgent.post("/api/users/me/social-links").send({
      platform: "GITHUB",
      label: "GitHub Utama",
      url: "https://github.com/rendra-test",
      displayOrder: 1,
    });
    expect(link1.status).toBe(201);
    socialLinkId = link1.body.data.id;

    const link2 = await ownerAgent.post("/api/users/me/social-links").send({
      platform: "INSTAGRAM",
      label: "Instagram",
      url: "https://instagram.com/rendra.test",
      displayOrder: 2,
    });
    expect(link2.status).toBe(201);

    // List
    const listRes = await ownerAgent.get("/api/users/me/social-links");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(2);

    // Update
    const patchRes = await ownerAgent
      .patch(`/api/users/me/social-links/${socialLinkId}`)
      .send({ label: "GitHub Portofolio" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.label).toBe("GitHub Portofolio");

    // Non-owner cannot update or delete (404)
    const nonOwnerPatch = await viewerAgent
      .patch(`/api/users/me/social-links/${socialLinkId}`)
      .send({ label: "Hacked" });
    expect(nonOwnerPatch.status).toBe(404);

    const nonOwnerDelete = await viewerAgent.delete(
      `/api/users/me/social-links/${socialLinkId}`
    );
    expect(nonOwnerDelete.status).toBe(404);

    // Delete second link
    const delRes = await ownerAgent.delete(
      `/api/users/me/social-links/${link2.body.data.id}`
    );
    expect(delRes.status).toBe(200);
  });

  // -------------------------------------------------------------------------
  // Certificates CRUD
  // -------------------------------------------------------------------------
  it("Certificates CRUD validates date range, URL, and ownership", async () => {
    // Invalid date range
    const badRange = await ownerAgent.post("/api/users/me/certificates").send({
      name: "AWS CCP",
      issuer: "Amazon",
      issueDate: "2025-06-01",
      expiryDate: "2024-01-01",
    });
    expect(badRange.status).toBe(400);

    // Invalid credential URL
    const badUrl = await ownerAgent.post("/api/users/me/certificates").send({
      name: "AWS CCP",
      issuer: "Amazon",
      credentialUrl: "javascript:alert(1)",
    });
    expect(badUrl.status).toBe(400);

    // Create valid
    const createRes = await ownerAgent.post("/api/users/me/certificates").send({
      name: "AWS Certified Cloud Practitioner",
      issuer: "Amazon Web Services",
      issueDate: "2024-01-15",
      expiryDate: "2027-01-15",
      credentialId: "AWS-12345",
      credentialUrl: "https://credly.com/badges/test",
      description: "Cloud foundation certification",
      displayOrder: 1,
    });
    expect(createRes.status).toBe(201);
    certificateId = createRes.body.data.id;

    // Update invalid merged date range
    const badMerged = await ownerAgent
      .patch(`/api/users/me/certificates/${certificateId}`)
      .send({ expiryDate: "2023-12-31" });
    expect(badMerged.status).toBe(400);

    // Valid update
    const patchRes = await ownerAgent
      .patch(`/api/users/me/certificates/${certificateId}`)
      .send({ credentialId: "AWS-67890" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.credentialId).toBe("AWS-67890");

    // Non-owner 404
    const nonOwnerDel = await viewerAgent.delete(
      `/api/users/me/certificates/${certificateId}`
    );
    expect(nonOwnerDel.status).toBe(404);

    // List
    const listRes = await ownerAgent.get("/api/users/me/certificates");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(1);

    // Delete temporary cert to verify DELETE works
    const temp = await ownerAgent.post("/api/users/me/certificates").send({
      name: "Temp Cert",
      issuer: "Temp Issuer",
    });
    expect(temp.status).toBe(201);
    const delRes = await ownerAgent.delete(
      `/api/users/me/certificates/${temp.body.data.id}`
    );
    expect(delRes.status).toBe(200);
  });

  // -------------------------------------------------------------------------
  // Experiences CRUD
  // -------------------------------------------------------------------------
  it("Experiences CRUD handles isCurrent endDate clearing and date validation", async () => {
    // Invalid date range
    const badRange = await ownerAgent.post("/api/users/me/experiences").send({
      title: "Analyst",
      company: "PT Bad",
      startDate: "2024-06-01",
      endDate: "2023-01-01",
      isCurrent: false,
    });
    expect(badRange.status).toBe(400);

    // isCurrent true forces endDate to null even if provided
    const currentRes = await ownerAgent.post("/api/users/me/experiences").send({
      title: "Senior Systems Analyst",
      company: "PT Current",
      employmentType: "Full-time",
      location: "Jakarta",
      startDate: "2024-01-01",
      endDate: "2026-01-01",
      isCurrent: true,
    });
    expect(currentRes.status).toBe(201);
    expect(currentRes.body.data.isCurrent).toBe(true);
    expect(currentRes.body.data.endDate).toBeNull();
    currentExperienceId = currentRes.body.data.id;

    // Past experience
    const pastRes = await ownerAgent.post("/api/users/me/experiences").send({
      title: "ERP Intern",
      company: "PT Past",
      employmentType: "Magang",
      location: "Bandung",
      startDate: "2022-06-01",
      endDate: "2022-12-31",
      isCurrent: false,
    });
    expect(pastRes.status).toBe(201);
    expect(pastRes.body.data.endDate).not.toBeNull();
    pastExperienceId = pastRes.body.data.id;

    // Update past experience to current -> clears endDate
    const updateToCurrent = await ownerAgent
      .patch(`/api/users/me/experiences/${pastExperienceId}`)
      .send({ isCurrent: true });
    expect(updateToCurrent.status).toBe(200);
    expect(updateToCurrent.body.data.endDate).toBeNull();

    // Revert back to past with valid endDate
    const revert = await ownerAgent
      .patch(`/api/users/me/experiences/${pastExperienceId}`)
      .send({ isCurrent: false, endDate: "2022-12-31" });
    expect(revert.status).toBe(200);
    expect(revert.body.data.endDate).not.toBeNull();

    // Update with invalid merged date range
    const badPatch = await ownerAgent
      .patch(`/api/users/me/experiences/${pastExperienceId}`)
      .send({ startDate: "2023-05-01" });
    expect(badPatch.status).toBe(400);

    // Delete temporary experience
    const temp = await ownerAgent.post("/api/users/me/experiences").send({
      title: "Freelance Dev",
      company: "Self-employed",
      startDate: "2021-01-01",
    });
    expect(temp.status).toBe(201);
    const delRes = await ownerAgent.delete(
      `/api/users/me/experiences/${temp.body.data.id}`
    );
    expect(delRes.status).toBe(200);

    const listRes = await ownerAgent.get("/api/users/me/experiences");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(2);
    expect(listRes.body.data[0].id).toBe(currentExperienceId);
  });

  // -------------------------------------------------------------------------
  // Skills CRUD
  // -------------------------------------------------------------------------
  it("Skills CRUD supports single add, bulk add, case-insensitive deduplication, and delete", async () => {
    // Single add
    const single = await ownerAgent
      .post("/api/users/me/skills")
      .send({ name: "PostgreSQL" });
    expect(single.status).toBe(201);
    expect(single.body.data.added.length).toBe(1);
    expect(single.body.data.items.length).toBe(1);

    // Bulk add with duplicate (different casing) inside DB and inside payload
    const bulk = await ownerAgent
      .post("/api/users/me/skills")
      .send({ names: ["postgresql", "TypeScript", "typescript", "System Design"] });
    expect(bulk.status).toBe(201);
    expect(bulk.body.data.added.map((s: { name: string }) => s.name)).toEqual([
      "TypeScript",
      "System Design",
    ]);
    expect(bulk.body.data.skipped).toEqual(["postgresql"]);
    expect(bulk.body.data.items.length).toBe(3);

    // Duplicate single add returns 200 with empty added
    const dup = await ownerAgent
      .post("/api/users/me/skills")
      .send({ name: "TYPESCRIPT" });
    expect(dup.status).toBe(200);
    expect(dup.body.data.added.length).toBe(0);
    expect(dup.body.data.skipped).toEqual(["TYPESCRIPT"]);

    skillIdToDelete = bulk.body.data.items.find(
      (s: { name: string }) => s.name === "System Design"
    ).id;

    // Non-owner delete fails 404
    const nonOwnerDel = await viewerAgent.delete(
      `/api/users/me/skills/${skillIdToDelete}`
    );
    expect(nonOwnerDel.status).toBe(404);

    // Owner delete succeeds
    const delRes = await ownerAgent.delete(`/api/users/me/skills/${skillIdToDelete}`);
    expect(delRes.status).toBe(200);

    const listRes = await ownerAgent.get("/api/users/me/skills");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(2);
  });

  // -------------------------------------------------------------------------
  // Public User Profile & Directory integration
  // -------------------------------------------------------------------------
  it("GET /api/users/directory includes headline, socialLinks (max 3), and _count", async () => {
    const res = await viewerAgent.get(
      `/api/users/directory?search=${encodeURIComponent(OWNER_NIM)}`
    );
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBe(1);
    const card = res.body.data.items[0];
    expect(card.headline).toBe("Senior Systems Analyst | AWS CCP | SI Widyatama '19");
    expect(card.socialLinks.length).toBe(1);
    expect(card._count).toEqual({
      socialLinks: 1,
      certificates: 1,
      experiences: 2,
      skills: 2,
    });
  });

  it("GET /api/users/:id enforces UUID validation, privacy toggles, verification gate, and approved-only activity", async () => {
    // Invalid UUID -> 400
    const badId = await viewerAgent.get("/api/users/not-a-valid-uuid");
    expect(badId.status).toBe(400);

    // Unverified viewer blocked from viewing another member -> 403
    const unverifiedRes = await unverifiedAgent.get(`/api/users/${ownerId}`);
    expect(unverifiedRes.status).toBe(403);

    // Verified viewer sees public profile with email & phone hidden (toggles false)
    const publicRes = await viewerAgent.get(`/api/users/${ownerId}`);
    expect(publicRes.status).toBe(200);
    const user = publicRes.body.data.user;
    expect(user.id).toBe(ownerId);
    expect(user.isSelf).toBe(false);
    expect(user.headline).toBe("Senior Systems Analyst | AWS CCP | SI Widyatama '19");
    expect(user.email).toBeUndefined();
    expect(user.phone).toBeUndefined();
    expect(user.socialLinks.length).toBe(1);
    expect(user.certificates.length).toBe(1);
    expect(user.experiences.length).toBe(2);
    expect(user.skills.length).toBe(2);

    // Only APPROVED (and active for jobs) activity returned
    expect(user.stats).toEqual({
      threadCount: 1,
      jobCount: 1,
      eventCount: 1,
    });
    expect(user.recentThreads.map((t: { title: string }) => t.title)).toEqual([
      "Approved Thread Portfolio Test",
    ]);
    expect(user.recentJobs.map((j: { roleTitle: string }) => j.roleTitle)).toEqual([
      "Approved Job Portfolio Test",
    ]);
    expect(user.recentEvents.map((e: { title: string }) => e.title)).toEqual([
      "Approved Event Portfolio Test",
    ]);

    // Self view includes email, phone, and isSelf = true
    const selfRes = await ownerAgent.get(`/api/users/${ownerId}`);
    expect(selfRes.status).toBe(200);
    expect(selfRes.body.data.user.isSelf).toBe(true);
    expect(selfRes.body.data.user.email).toBe(OWNER_EMAIL);
    expect(selfRes.body.data.user.phone).toBe("+6281234567890");

    // Admin with users.read can see email and phone even when hidden
    const adminRes = await adminAgent.get(`/api/users/${ownerId}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.user.email).toBe(OWNER_EMAIL);
    expect(adminRes.body.data.user.phone).toBe("+6281234567890");

    // Enable privacy toggles -> email & phone become visible to verified viewer
    await ownerAgent
      .patch("/api/users/me/privacy")
      .send({ showEmailInDirectory: true, showPhoneInDirectory: true });
    const withContact = await viewerAgent.get(`/api/users/${ownerId}`);
    expect(withContact.status).toBe(200);
    expect(withContact.body.data.user.email).toBe(OWNER_EMAIL);
    expect(withContact.body.data.user.phone).toBe("+6281234567890");

    // Hide from directory -> other verified viewer gets 404, self and admin still get 200
    await ownerAgent
      .patch("/api/users/me/privacy")
      .send({ isVisibleInDirectory: false });
    const hiddenForViewer = await viewerAgent.get(`/api/users/${ownerId}`);
    expect(hiddenForViewer.status).toBe(404);

    const hiddenForSelf = await ownerAgent.get(`/api/users/${ownerId}`);
    expect(hiddenForSelf.status).toBe(200);
    expect(hiddenForSelf.body.data.user.isSelf).toBe(true);

    const hiddenForAdmin = await adminAgent.get(`/api/users/${ownerId}`);
    expect(hiddenForAdmin.status).toBe(200);
  });
});
