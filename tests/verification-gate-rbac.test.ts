import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/config/db";
import { invalidateRolePermissionsCache } from "../src/config/permissionStore";

const TEST_EMAILS = [
  "vgate.pending@widyatama.ac.id",
  "vgate.verified@widyatama.ac.id",
  "vgate.operator@widyatama.ac.id",
];
const TEST_NIMS = ["2499200001", "2499200002", "2499200003"];

describe("Wave 2A: Strict Verification Gate & Dynamic DB RBAC Tests", () => {
  const superAdminAgent = request.agent(app);
  const pendingAgent = request.agent(app);
  const verifiedAgent = request.agent(app);
  const operatorAgent = request.agent(app);

  let pendingUserId = "";
  let verifiedUserId = "";
  let operatorUserId = "";
  let seededThreadId = "";
  let uploadedDocPath = "";

  const createdThreadIds: string[] = [];
  const createdChangeRequestIds: string[] = [];

  async function cleanup() {
    // Restore ALUMNI & ADMIN_VIEWER role permissions to defaults if mutated
    await superAdminAgent
      .post("/api/admin/rbac/roles/ALUMNI/reset")
      .catch(() => undefined);
    await superAdminAgent
      .post("/api/admin/rbac/roles/ADMIN_VIEWER/reset")
      .catch(() => undefined);
    invalidateRolePermissionsCache();

    if (createdThreadIds.length > 0) {
      await prisma.thread
        .deleteMany({ where: { id: { in: createdThreadIds } } })
        .catch(() => undefined);
    }
    if (createdChangeRequestIds.length > 0) {
      await prisma.profileChangeRequest
        .deleteMany({ where: { id: { in: createdChangeRequestIds } } })
        .catch(() => undefined);
    }
    await prisma.auditLog
      .deleteMany({
        where: {
          OR: [
            { actorEmail: { in: TEST_EMAILS } },
            { targetId: { in: [pendingUserId, verifiedUserId, operatorUserId].filter(Boolean) } },
            { summary: { contains: "249920000" } },
            { action: { in: ["ROLE_PERMISSIONS_UPDATED", "ROLE_PERMISSIONS_RESET"] } },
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

    if (uploadedDocPath) {
      await fs.promises
        .unlink(path.resolve(process.cwd(), uploadedDocPath))
        .catch(() => undefined);
    }
  }

  beforeAll(async () => {
    await cleanup();

    const saLogin = await superAdminAgent.post("/api/auth/admin-login").send({
      identifier: "admin.si@widyatama.ac.id",
      password: "AdminWidyatama#2026",
    });
    expect(saLogin.status).toBe(200);

    // Pick a seeded thread for detail endpoint tests
    const threadsRes = await superAdminAgent.get("/api/threads?limit=1");
    expect(threadsRes.status).toBe(200);
    seededThreadId = threadsRes.body.data.items[0].id;

    // Create pending (email-verified, unapproved) user
    const pRes = await superAdminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[0],
      email: TEST_EMAILS[0],
      fullName: "VGate Pending Student",
      password: "Password#123",
      cohortYear: 2024,
      academicStatus: "STUDENT",
      role: "ALUMNI",
      isVerified: false,
      verificationStatus: "PENDING",
    });
    expect(pRes.status).toBe(201);
    pendingUserId = pRes.body.data.user.id;
    await prisma.user.update({
      where: { id: pendingUserId },
      data: { emailVerifiedAt: new Date() },
    });

    const pLogin = await pendingAgent.post("/api/auth/login").send({
      identifier: TEST_EMAILS[0],
      password: "Password#123",
    });
    expect(pLogin.status).toBe(200);

    // Create verified user
    const vRes = await superAdminAgent.post("/api/admin/users").send({
      nim: TEST_NIMS[1],
      email: TEST_EMAILS[1],
      fullName: "VGate Verified Alumni",
      password: "Password#123",
      cohortYear: 2020,
      academicStatus: "ALUMNI",
      role: "ALUMNI",
      isVerified: true,
    });
    expect(vRes.status).toBe(201);
    verifiedUserId = vRes.body.data.user.id;

    const vLogin = await verifiedAgent.post("/api/auth/login").send({
      identifier: TEST_EMAILS[1],
      password: "Password#123",
    });
    expect(vLogin.status).toBe(200);

    // Create test operator
    const opRes = await superAdminAgent.post("/api/admin/admins").send({
      nim: TEST_NIMS[2],
      email: TEST_EMAILS[2],
      fullName: "VGate Test Operator",
      password: "Password#123",
      role: "ADMIN_OPERATOR",
    });
    expect(opRes.status).toBe(201);
    operatorUserId = opRes.body.data.user.id;

    const opLogin = await operatorAgent.post("/api/auth/admin-login").send({
      identifier: TEST_EMAILS[2],
      password: "Password#123",
    });
    expect(opLogin.status).toBe(200);
  });

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it("1-3. Strictly gates unverified users (PENDING/UNDER_REVIEW/NEEDS_REVISION/REJECTED) from community & directory, allows profile/resubmit/deletion, and unlocks on approval", async () => {
    // Upload KTM document first while PENDING so own document endpoint can be tested
    const docUpload = await pendingAgent
      .post("/api/users/me/verification-document")
      .attach("verificationDocument", Buffer.from("fake-png-bytes"), {
        filename: "vgate-ktm.png",
        contentType: "image/png",
      });
    expect(docUpload.status).toBe(200);
    uploadedDocPath = docUpload.body.data.user.verificationDocPath;

    // Test across PENDING, UNDER_REVIEW, NEEDS_REVISION, REJECTED
    const unverifiedStatuses = [
      { status: "PENDING", reason: null },
      { status: "UNDER_REVIEW", reason: "Sedang diperiksa." },
      { status: "NEEDS_REVISION", reason: "Foto buram." },
      { status: "REJECTED", reason: "Tidak sesuai NIM." },
    ] as const;

    for (const st of unverifiedStatuses) {
      if (st.status !== "PENDING") {
        const stRes = await superAdminAgent
          .post(`/api/admin/registrations/${pendingUserId}/status`)
          .send({ status: st.status, reason: st.reason });
        expect(stRes.status).toBe(200);
      }

      // Blocked community endpoints (403 VERIFICATION_REQUIRED)
      const blockedChecks = await Promise.all([
        pendingAgent.get("/api/categories"),
        pendingAgent.get("/api/threads"),
        pendingAgent.get(`/api/threads/${seededThreadId}`),
        pendingAgent.post("/api/threads").send({
          title: "Blocked Thread Title 12345",
          categoryId: "any",
          body: "Blocked thread body content over twenty characters.",
        }),
        pendingAgent.get("/api/jobs"),
        pendingAgent.post("/api/jobs").send({
          roleTitle: "Blocked Job",
          company: "PT Blocked",
          workMode: "Remote",
          location: "Bandung",
          description: "Blocked job posting description text.",
        }),
        pendingAgent.get("/api/events"),
        pendingAgent.post("/api/events").send({
          title: "Blocked Event",
          description: "Blocked event description text.",
          format: "Daring",
          location: "Zoom",
          eventDate: "2026-12-25T10:00:00Z",
        }),
        pendingAgent.get("/api/announcements"),
        pendingAgent.get("/api/users/directory"),
        pendingAgent.get("/api/reports/me"),
        pendingAgent.post("/api/reports").send({
          targetType: "GENERAL_FEEDBACK",
          subject: "Blocked Feedback",
          description: "Blocked feedback description over ten chars.",
        }),
        pendingAgent.post("/api/requests").send({
          type: "PROFILE_UPDATE",
          payload: { city: "Jakarta" },
          reason: "Ingin mengubah kota sebelum verifikasi.",
        }),
        pendingAgent.post("/api/requests").send({
          type: "ACADEMIC_CORRECTION",
          payload: { cohortYear: 2023 },
          reason: "Ingin mengubah angkatan sebelum verifikasi.",
        }),
      ]);

      for (const res of blockedChecks) {
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("VERIFICATION_REQUIRED");
      }

      // Allowed self-service endpoints for unverified users
      expect((await pendingAgent.get("/api/auth/me")).status).toBe(200);
      expect((await pendingAgent.get("/api/users/me")).status).toBe(200);
      expect((await pendingAgent.get("/api/users/me/registration-history")).status).toBe(200);
      expect((await pendingAgent.get("/api/notifications")).status).toBe(200);
      expect(
        (await pendingAgent.get(`/api/admin/verifications/${pendingUserId}/document`)).status
      ).toBe(200);
    }

    // Unverified user excluded from directory (even when queried by verified user)
    const dirCheck = await verifiedAgent.get(
      `/api/users/directory?search=${encodeURIComponent(TEST_NIMS[0])}`
    );
    expect(dirCheck.status).toBe(200);
    expect(dirCheck.body.data.items.length).toBe(0);

    // Allowed: ACCOUNT_DELETION request while unverified
    const delReq = await pendingAgent.post("/api/requests").send({
      type: "ACCOUNT_DELETION",
      payload: {},
      reason: "Saya salah mendaftar dan ingin menghapus akun ini.",
    });
    expect(delReq.status).toBe(201);
    createdChangeRequestIds.push(delReq.body.data.id);

    // Allowed: Resubmit verification
    const resubmit = await pendingAgent
      .patch("/api/users/me/resubmit-verification")
      .field("fullName", "VGate Pending Resubmitted");
    expect(resubmit.status).toBe(200);
    expect(resubmit.body.data.user.verificationStatus).toBe("PENDING");

    // Admin approves -> community & directory immediately unlock!
    const approve = await superAdminAgent
      .post(`/api/admin/registrations/${pendingUserId}/status`)
      .send({ status: "APPROVED", reason: "Disetujui." });
    expect(approve.status).toBe(200);

    const unlockedCats = await pendingAgent.get("/api/categories");
    expect(unlockedCats.status).toBe(200);
    const firstCatId = unlockedCats.body.data[0].id as string;

    expect((await pendingAgent.get("/api/threads")).status).toBe(200);
    const unlockedDir = await pendingAgent.get(
      `/api/users/directory?search=${encodeURIComponent(TEST_NIMS[0])}`
    );
    expect(unlockedDir.status).toBe(200);
    expect(unlockedDir.body.data.items.length).toBe(1);

    const createThread = await pendingAgent.post("/api/threads").send({
      title: "Diskusi Pertama Setelah Akun Disetujui",
      categoryId: firstCatId,
      body: "Sekarang akun saya sudah diverifikasi dan dapat berdiskusi.",
    });
    expect(createThread.status).toBe(201);
    createdThreadIds.push(createThread.body.data.id);
  });

  it("4. Supports live DB-backed role permissions CRUD, SUPER_ADMIN lock, and immediate enforcement", async () => {
    const catalogRes = await superAdminAgent.get("/api/admin/rbac/catalog");
    expect(catalogRes.status).toBe(200);
    expect(catalogRes.body.data.permissions.length).toBe(23);
    expect(catalogRes.body.data.roles.map((r: { role: string }) => r.role)).toEqual([
      "SUPER_ADMIN",
      "ADMIN_VERIFIKATOR",
      "ADMIN_OPERATOR",
      "ADMIN_VIEWER",
      "ALUMNI",
    ]);

    // SUPER_ADMIN is locked
    const lockRes = await superAdminAgent
      .put("/api/admin/rbac/roles/SUPER_ADMIN/permissions")
      .send({ permissions: ["admin.access"] });
    expect(lockRes.status).toBe(400);
    expect(lockRes.body.error.code).toBe("PROTECTED_ROLE");

    // Strip threads.create from ALUMNI -> verified alumni immediately gets 403 on POST /api/threads
    const updateAlumniRole = await superAdminAgent
      .put("/api/admin/rbac/roles/ALUMNI/permissions")
      .send({ permissions: ["community.access", "jobs.create", "events.create"] });
    expect(updateAlumniRole.status).toBe(200);
    expect(updateAlumniRole.body.data.role.permissions).not.toContain("threads.create");

    const cats = await verifiedAgent.get("/api/categories");
    const blockedThread = await verifiedAgent.post("/api/threads").send({
      title: "Blocked Because Role Lost Threads Create",
      categoryId: cats.body.data[0].id,
      body: "Isi diskusi yang ditolak karena izin threads.create dicabut dari role.",
    });
    expect(blockedThread.status).toBe(403);

    // Reset ALUMNI back to defaults -> immediately succeeds again
    const resetAlumni = await superAdminAgent.post(
      "/api/admin/rbac/roles/ALUMNI/reset"
    );
    expect(resetAlumni.status).toBe(200);
    expect(resetAlumni.body.data.role.permissions).toContain("threads.create");

    const allowedThread = await verifiedAgent.post("/api/threads").send({
      title: "Allowed After Role Permissions Reset",
      categoryId: cats.body.data[0].id,
      body: "Izin threads.create kembali aktif setelah role direset.",
    });
    expect(allowedThread.status).toBe(201);
    createdThreadIds.push(allowedThread.body.data.id);

    // Confirm audit logs recorded both update and reset
    const logsRes = await superAdminAgent.get(
      "/api/admin/audit-logs?targetType=RBAC_ROLE"
    );
    expect(logsRes.status).toBe(200);
    const actions = logsRes.body.data.items.map((i: { action: string }) => i.action);
    expect(actions).toContain("ROLE_PERMISSIONS_UPDATED");
    expect(actions).toContain("ROLE_PERMISSIONS_RESET");
  });

  it("5. Supports per-user GRANT and REVOKE overrides across community & admin scopes with live enforcement", async () => {
    const cats = await verifiedAgent.get("/api/categories");
    const firstCatId = cats.body.data[0].id as string;

    // Revoke threads.create from verifiedUserId
    const revokeThread = await superAdminAgent
      .put(`/api/admin/users/${verifiedUserId}/permissions`)
      .send({
        overrides: [
          {
            permission: "threads.create",
            effect: "REVOKE",
            reason: "Pembatasan sementara pembuatan utas.",
          },
        ],
      });
    expect(revokeThread.status).toBe(200);
    expect(revokeThread.body.data.effectivePermissions).not.toContain("threads.create");

    const blockedThread = await verifiedAgent.post("/api/threads").send({
      title: "Thread Blocked By Per-User Revoke Override",
      categoryId: firstCatId,
      body: "Seharusnya ditolak karena override REVOKE threads.create.",
    });
    expect(blockedThread.status).toBe(403);

    // Revoke community.access -> verified user gets 403 COMMUNITY_ACCESS_RESTRICTED
    const revokeCommunity = await superAdminAgent
      .put(`/api/admin/users/${verifiedUserId}/permissions`)
      .send({
        overrides: [
          {
            permission: "community.access",
            effect: "REVOKE",
            reason: "Akses portal dibatasi sementara.",
          },
        ],
      });
    expect(revokeCommunity.status).toBe(200);

    const restrictedGet = await verifiedAgent.get("/api/threads");
    expect(restrictedGet.status).toBe(403);
    expect(restrictedGet.body.error.code).toBe("COMMUNITY_ACCESS_RESTRICTED");

    // Grant admin.access + audit.read to verified alumni -> can access GET /api/admin/audit-logs!
    const grantAdminAudit = await superAdminAgent
      .put(`/api/admin/users/${verifiedUserId}/permissions`)
      .send({
        overrides: [
          { permission: "admin.access", effect: "GRANT", reason: "Auditor ad-hoc" },
          { permission: "audit.read", effect: "GRANT", reason: "Auditor ad-hoc" },
        ],
      });
    expect(grantAdminAudit.status).toBe(200);
    expect(grantAdminAudit.body.data.effectivePermissions).toContain("admin.access");
    expect(grantAdminAudit.body.data.effectivePermissions).toContain("audit.read");

    const auditAsGranted = await verifiedAgent.get("/api/admin/audit-logs");
    expect(auditAsGranted.status).toBe(200);

    // Check notification & audit log generated
    const userNotifs = await verifiedAgent.get("/api/notifications");
    expect(
      userNotifs.body.data.items.some(
        (n: { title: string }) => n.title === "Pembaruan Hak Akses Akun"
      )
    ).toBe(true);

    // Revoke admin.access from operator -> operator immediately loses admin console access
    const revokeOpAdmin = await superAdminAgent
      .put(`/api/admin/users/${operatorUserId}/permissions`)
      .send({
        overrides: [
          {
            permission: "admin.access",
            effect: "REVOKE",
            reason: "Uji pencabutan akses admin.",
          },
        ],
      });
    expect(revokeOpAdmin.status).toBe(200);

    const opBlocked = await operatorAgent.get("/api/admin/users");
    expect(opBlocked.status).toBe(403);

    // Restore operator & verified user overrides
    await superAdminAgent
      .put(`/api/admin/users/${operatorUserId}/permissions`)
      .send({ overrides: [] });
    await superAdminAgent
      .put(`/api/admin/users/${verifiedUserId}/permissions`)
      .send({ overrides: [] });
  });

  it("6. Enforces privilege escalation and self-modification guards", async () => {
    const saMe = await superAdminAgent.get("/api/auth/me");
    const superAdminId = saMe.body.data.user.id as string;

    // Self permission override blocked
    const selfOverride = await superAdminAgent
      .put(`/api/admin/users/${superAdminId}/permissions`)
      .send({ overrides: [] });
    expect(selfOverride.status).toBe(400);
    expect(selfOverride.body.error.code).toBe("CANNOT_MODIFY_OWN_PERMISSIONS");

    // Self role change blocked
    const selfRole = await superAdminAgent
      .patch(`/api/admin/users/${superAdminId}/role`)
      .send({ role: "ALUMNI" });
    expect(selfRole.status).toBe(400);
    expect(selfRole.body.error.code).toBe("CANNOT_CHANGE_OWN_ROLE");

    // Target SUPER_ADMIN protected from overrides
    // Give operator permissions.manage temporarily to test non-superadmin escalation guards
    await superAdminAgent
      .put(`/api/admin/users/${operatorUserId}/permissions`)
      .send({
        overrides: [
          { permission: "permissions.manage", effect: "GRANT", reason: "Escalation test" },
        ],
      });

    const targetSuperAdmin = await operatorAgent
      .put(`/api/admin/users/${superAdminId}/permissions`)
      .send({ overrides: [] });
    expect(targetSuperAdmin.status).toBe(400);
    expect(targetSuperAdmin.body.error.code).toBe("PROTECTED_SUPER_ADMIN");

    // Non-super-admin cannot grant sensitive permissions (admins.manage, permissions.manage, users.role)
    const escalateGrant = await operatorAgent
      .put(`/api/admin/users/${verifiedUserId}/permissions`)
      .send({
        overrides: [
          { permission: "admins.manage", effect: "GRANT", reason: "Illegal escalation" },
        ],
      });
    expect(escalateGrant.status).toBe(403);

    // Operator without admins.manage cannot edit/suspend another admin account via PATCH /users/:id
    const editAdminByOp = await operatorAgent
      .patch(`/api/admin/users/${superAdminId}`)
      .send({ fullName: "Attempted Hijack" });
    expect(editAdminByOp.status).toBe(403);

    // Operator without registrations.review cannot approve a user via PATCH /users/:id
    const approveByOp = await operatorAgent
      .patch(`/api/admin/users/${verifiedUserId}`)
      .send({ verificationStatus: "PENDING", isVerified: false });
    expect(approveByOp.status).toBe(403);
  });
});
