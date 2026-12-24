# Backend API — Forum Alumni Sistem Informasi (Universitas Widyatama)

Layanan backend REST API standalone untuk portal **Forum Alumni Sistem Informasi Universitas Widyatama**. Berjalan terpisah di direktori saudara (`backend/`) berdampingan dengan aplikasi Next.js (`frontend/`), terhubung ke basis data lokal **PostgreSQL (`forum_alumni_si`)** menggunakan **Prisma ORM**.

---

## 1. Arsitektur Proyek & Tech Stack

### Pengembangan Lokal

```text
WEB/
├── frontend/   # Next.js (App Router, React 19, Tailwind CSS v4) -> :3000
│               # Mem-proxy /api/:path* ke backend via next.config.ts rewrites
└── backend/    # Express 5 + TypeScript + Prisma ORM + PostgreSQL -> :4000
```

### Produksi (Routing Independen via Cloudflare Tunnel)

```text
https://forum.vrgsptn.my.id
  ├── /api/*  ──▶ Cloudflare Tunnel ──▶ Express Backend (127.0.0.1:4000, PM2: forum-backend)
  └── /*      ──▶ Cloudflare Tunnel ──▶ Next.js Frontend (127.0.0.1:3000, PM2: forum-frontend)
```

- Di produksi, request `/api/*` diarahkan langsung oleh Cloudflare Tunnel ke Express (`127.0.0.1:4000`) tanpa melewati rewrite Next.js, sehingga frontend dan backend dapat di-deploy secara independen sambil tetap berbagi origin yang sama (`https://forum.vrgsptn.my.id`) untuk cookie sesi HTTP-only (`SameSite=Lax`, `Secure`, `Path=/`).
- Health check tersedia di `GET /health` (lokal VPS) dan `GET /api/health` (dapat diakses eksternal di `https://forum.vrgsptn.my.id/api/health`, dikecualikan dari rate limiter dan autentikasi).
- Pengembangan lokal tetap memanfaatkan rewrite `next.config.ts` agar `/api/*` diteruskan ke `http://localhost:4000`.

- **Runtime & Framework**: Node.js, Express 5 (`express`), TypeScript 6
- **ORM & Database**: Prisma ORM 7 (`@prisma/client`, `@prisma/adapter-pg`) + PostgreSQL (`forum_alumni_si`)
- **Keamanan, RBAC, & Audit**:
  - **4-Role Admin RBAC** (`SUPER_ADMIN` / alias `ADMIN`, `ADMIN_VERIFIKATOR`, `ADMIN_OPERATOR`, `ADMIN_VIEWER`) dengan matriks permission granular (`src/config/permissions.ts`)
  - **Proteksi CSRF** (`src/middleware/csrf.ts`): memvalidasi `Origin` / `Referer` dan `Sec-Fetch-Site` pada seluruh request mutasi `/api/*` (`POST`, `PUT`, `PATCH`, `DELETE`)
  - **Audit Trail** (`AuditLog` via `src/utils/audit.ts`): mencatat aksi login admin, perubahan status registrasi, pengelolaan pengguna/admin, moderasi, review pengajuan/laporan, dan ekspor data
  - Zod 4 (`zod`), `helmet`, `cors`, `express-rate-limit`, `cookie-parser`, `bcryptjs`
- **Upload & Ekspor**: `multer` (dokumen KTM/ijazah `.jpg/.jpeg/.png/.webp/.pdf` maks 5 MB), `exceljs` (ekspor `.xlsx` dan CSV UTF-8 BOM)
- **Email & Pengujian**: `nodemailer` (`SMTP_*` atau `MAIL_MODE=dev-outbox`), Vitest + Supertest (`vitest`, `supertest`)

---

## 2. Struktur Direktori

```text
backend/
├── prisma/
│   ├── schema.prisma          # Skema relasional 18 model PostgreSQL & enum RBAC/governance
│   ├── migrations/            # Migrasi SQL Prisma (init + admin_rbac_governance)
│   └── seed.ts                # Seeder 4 admin RBAC, sampel 5 status, audit log, dll.
├── src/
│   ├── config/                # env.ts, db.ts, permissions.ts (matriks RBAC)
│   ├── middleware/            # auth.ts (requireAuth, requireAnyAdmin, requirePermission), csrf.ts, errorHandler.ts, rateLimit.ts, upload.ts
│   ├── modules/
│   │   ├── admin/             # Overview, analytics, audit logs, 5-status registrations, users, admins, change-requests, moderation, reports, registry, export
│   │   ├── announcements/     # Pengumuman resmi prodi (content.manage)
│   │   ├── auth/              # Register, verify-email (OTP/link), login, admin-login, logout, me, reset password
│   │   ├── categories/        # Kategori diskusi
│   │   ├── events/            # Kegiatan alumni & RSVP
│   │   ├── jobs/              # Lowongan kerja, rujukan alumni, & status moderasi
│   │   ├── notifications/     # Notifikasi pengguna
│   │   ├── reports/           # Laporan penyalahgunaan & masukan anggota
│   │   ├── requests/          # Pengajuan perubahan profil, koreksi akademik, & hapus akun
│   │   ├── threads/           # Utas diskusi, balasan, upvote (support), bookmark
│   │   └── users/             # Profil saya (/me), privasi direktori, riwayat & ajukan ulang verifikasi, ganti sandi, direktori
│   ├── types/express.d.ts     # Augmentasi req.user & req.sessionId
│   ├── utils/                 # adminNotify.ts, audit.ts, crypto.ts, mailer.ts, response.ts, serializers.ts, userSerializer.ts
│   ├── app.ts                 # Konfigurasi Express app, CSRF, rate limiter, & router mounting
│   └── server.ts              # HTTP entrypoint (:4000)
├── tests/
│   ├── auth-users.test.ts     # Integration test autentikasi, admin-login, accountStatus, verifikasi, profil, direktori
│   ├── features-admin.test.ts # Integration test forum, komunitas, master data & ekspor
│   └── admin-rbac-audit.test.ts # Integration test matriks RBAC, CSRF, 5-status workflow, change requests, reports, moderasi, audit logs
├── logs/                      # Berisi dev-outbox.log saat MAIL_MODE=dev-outbox
├── uploads/                   # Direktori penyimpanan berkas verifikasi KTM
├── .env.example               # Template variabel lingkungan
└── package.json
```

---

## 3. Role-Based Access Control (RBAC), Alur Verifikasi 5-Status, & Pemisahan Status Akun

### Matriks Izin 4-Role Admin (`src/config/permissions.ts`)

Peran `ADMIN` dipertahankan sebagai alias kompatibilitas penuh dari `SUPER_ADMIN`.

| Permission | `SUPER_ADMIN` / `ADMIN` | `ADMIN_VERIFIKATOR` | `ADMIN_OPERATOR` | `ADMIN_VIEWER` |
| :--- | :---: | :---: | :---: | :---: |
| `admin.access` | ✅ | ✅ | ✅ | ✅ |
| `registrations.read` | ✅ | ✅ | ✅ | ✅ |
| `registrations.review` | ✅ | ✅ | ❌ | ❌ |
| `users.read` | ✅ | ✅ | ✅ | ✅ |
| `users.write` | ✅ | ❌ | ✅ | ❌ |
| `users.delete` | ✅ | ❌ | ❌ | ❌ |
| `users.role` | ✅ | ❌ | ❌ | ❌ |
| `admins.manage` | ✅ | ❌ | ❌ | ❌ |
| `content.manage` | ✅ | ❌ | ✅ | ❌ |
| `requests.read` | ✅ | ✅ | ✅ | ✅ |
| `requests.review` | ✅ | ✅ | ✅ | ❌ |
| `reports.read` | ✅ | ✅ | ✅ | ✅ |
| `reports.manage` | ✅ | ❌ | ✅ | ❌ |
| `registry.read` | ✅ | ✅ | ✅ | ✅ |
| `registry.write` | ✅ | ✅ | ✅ | ❌ |
| `analytics.read` | ✅ | ✅ | ✅ | ✅ |
| `export.data` | ✅ | ❌ | ✅ | ✅ |
| `audit.read` | ✅ | ❌ | ❌ | ✅ |

### Alur Status Verifikasi (`VerificationStatus`) vs Status Akun (`AccountStatus`)

- **`VerificationStatus` (5 tahap)**:
  - `PENDING`: Pendaftar baru (termasuk setelah OTP jika NIM belum cocok otomatis dengan `AcademicRegistry`) atau pengajuan ulang dari anggota.
  - `UNDER_REVIEW`: Sedang diperiksa oleh tim verifikator.
  - `NEEDS_REVISION`: Dokumen KTM / data akademik perlu diperbaiki oleh pendaftar (`reason` wajib, dapat diajukan ulang melalui `PATCH /api/users/me/resubmit-verification`).
  - `APPROVED`: Keanggotaan terverifikasi (`isVerified = true`); otomatis tercapai jika email terverifikasi dan NIM cocok di `AcademicRegistry`, atau disetujui oleh `ADMIN_VERIFIKATOR` / `SUPER_ADMIN`.
  - `REJECTED`: Pendaftaran ditolak dengan alasan tertulis (`reason` wajib).
  - Seluruh transisi terekam di `registration_status_histories` dan mengirim email notifikasi. Catatan internal (`internalAdminNote` / `internalNote`) tidak pernah diekspos ke pengguna non-admin.
- **`AccountStatus` (3 status terpisah)**:
  - `ACTIVE`: Akun aktif dan dapat masuk (`isActive = true`).
  - `INACTIVE`: Akun dinonaktifkan; login ditolak (`403 ACCOUNT_INACTIVE`) dan sesi aktif otomatis dibatalkan.
  - `SUSPENDED`: Akun ditangguhkan dengan `suspendReason` dan `suspendedAt`; login ditolak (`403 ACCOUNT_SUSPENDED`) dan sesi aktif segera dicabut.

---

## 4. Setup Basis Data & Instalasi

### Prasyarat
- Node.js 20+ dan npm
- PostgreSQL lokal aktif di port `5432` dengan database `forum_alumni_si`:

```bash
createdb -h localhost -U postgres forum_alumni_si
```

### Langkah Setup

```bash
cd backend
npm install
cp .env.example .env
```

Sesuaikan `DATABASE_URL` pada `.env` jika perlu, lalu jalankan migrasi dan seeder (disarankan menyetel `MAIL_MODE=dev-outbox` saat seeding lokal):

```bash
npm run db:migrate
MAIL_MODE=dev-outbox npm run db:seed
```

---

## 5. Referensi Variabel Lingkungan (`.env.example`)

| Variabel | Nilai Default / Contoh | Keterangan |
| :--- | :--- | :--- |
| `PORT` | `4000` | Port server HTTP Express |
| `NODE_ENV` | `development` | Mode runtime (`development` / `production` / `test`) |
| `FRONTEND_URL` | `http://localhost:3000` | Origin frontend yang diizinkan oleh CORS & CSRF check |
| `DATABASE_URL` | `postgresql://postgres@localhost:5432/forum_alumni_si?schema=public` | Connection string PostgreSQL lokal |
| `SESSION_COOKIE_NAME` | `forum_alumni_session` | Nama HTTP-only session cookie |
| `SESSION_TTL_DAYS` | `7` | Masa berlaku sesi standar (hari) |
| `REMEMBER_ME_TTL_DAYS` | `30` | Masa berlaku sesi saat "Ingat Saya" aktif (hari) |
| `ALLOWED_EMAIL_DOMAINS` | `widyatama.ac.id,.ac.id,.edu` | Daftar domain email kampus yang diizinkan saat registrasi |
| `MAIL_MODE` | `dev-outbox` | Mode pengiriman email (`dev-outbox` atau `smtp`) |
| `SMTP_HOST` | *(kosong)* | Host server SMTP (wajib jika `MAIL_MODE=smtp`) |
| `SMTP_PORT` | `587` | Port SMTP (`587` / `465`) |
| `SMTP_USER` | *(kosong)* | Username autentikasi SMTP |
| `SMTP_PASS` | *(kosong)* | Password / app password SMTP |
| `SMTP_FROM` | `"Forum Alumni SI Widyatama <no-reply@widyatama.ac.id>"` | Alamat pengirim email |
| `UPLOAD_DIR` | `uploads` | Direktori penyimpanan dokumen KTM/ijazah |

---

## 6. Mode Pengiriman Email Verifikasi & Notifikasi Alur Kerja

Aplikasi mendukung dua mode mailer (`src/utils/mailer.ts`):

1. **`MAIL_MODE=dev-outbox` (Default pengembangan lokal & dipaksakan pada `NODE_ENV=test`)**  
   Seluruh email (OTP verifikasi, tautan verifikasi/reset sandi, serta email transisi registrasi `RECEIVED`, `UNDER_REVIEW`, `NEEDS_REVISION`, `APPROVED`, `REJECTED`, dan review `ProfileChangeRequest`) ditulis aman ke **`backend/logs/dev-outbox.log`** tanpa mengirim email keluar.
2. **`MAIL_MODE=smtp` (Produksi / Staging)**  
   Menggunakan **Nodemailer** melalui konfigurasi `SMTP_*`. Dibungkus `try/catch` sehingga kegagalan koneksi SMTP tercatat di log tanpa menggagalkan transaksi database.

---

## 7. Ringkasan Data Seed (`prisma/seed.ts`)

Seeder bersifat idempoten dan mengisi kategori diskusi, 11 entri `academic_registries`, 4 admin RBAC, 8 akun alumni/mahasiswa di seluruh 5 status verifikasi + sampel `SUSPENDED`, utas diskusi, acara, lowongan, pengumuman, riwayat status, pengajuan perubahan, laporan, dan audit log.

### Akun Seed Admin RBAC (Kata Sandi: `AdminWidyatama#2026`)

| Peran (`Role`) | Nama | NIM | Email |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | Admin Prodi SI Widyatama | `1006000001` | `admin.si@widyatama.ac.id` |
| `ADMIN_VERIFIKATOR` | Verifikator Keanggotaan SI | `1006000002` | `verifikator.si@widyatama.ac.id` |
| `ADMIN_OPERATOR` | Operator Komunitas SI | `1006000003` | `operator.si@widyatama.ac.id` |
| `ADMIN_VIEWER` | Auditor & Viewer Prodi SI | `1006000004` | `viewer.si@widyatama.ac.id` |

### Akun Seed Alumni & Mahasiswa (Kata Sandi: `Widyatama#2026`)

| Nama | NIM | Email | `AcademicStatus` | `VerificationStatus` | `AccountStatus` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Raka Pradipta | `1906341820` | `raka.pradipta@widyatama.ac.id` | `ALUMNI` | `APPROVED` | `ACTIVE` |
| Nadira Kusuma | `1606892140` | `nadira.kusuma@widyatama.ac.id` | `ALUMNI` | `APPROVED` | `ACTIVE` |
| Dhamdani Putra | `2206412098` | `dhamdani.putra@widyatama.ac.id` | `STUDENT` | `APPROVED` | `ACTIVE` |
| Salsa Amalia | `2306512044` | `salsa.amalia@widyatama.ac.id` | `STUDENT` | `PENDING` | `ACTIVE` |
| Bagas Prakoso | `1706210045` | `bagas.prakoso@widyatama.ac.id` | `ALUMNI` | `UNDER_REVIEW` | `ACTIVE` |
| Tiara Permatasari | `1806310088` | `tiara.permatasari@widyatama.ac.id` | `ALUMNI` | `NEEDS_REVISION` | `ACTIVE` |
| Fajar Ramadhan | `2006410012` | `fajar.ramadhan@widyatama.ac.id` | `ALUMNI` | `REJECTED` | `ACTIVE` |
| Citra Lestari | `1506110019` | `citra.lestari@widyatama.ac.id` | `ALUMNI` | `APPROVED` | `SUSPENDED` |

- **Entri `AcademicRegistry` QA (`2406999001`)**: `Bima Nugraha` tersedia di `academic_registries` **tanpa** akun di `users` untuk menguji alur pendaftaran mahasiswa baru & auto-verifikasi setelah OTP.

---

## 8. Daftar Perintah NPM

| Perintah | Deskripsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan dengan `tsx watch src/server.ts` di port `4000` |
| `npm run build` | Mengompilasi TypeScript ke direktori `dist/` (`tsc`) |
| `npm start` | Menjalankan hasil build produksi (`node dist/server.js`) |
| `npm test` | Menjalankan seluruh integration tests (`vitest run`) dengan `MAIL_MODE=dev-outbox` |
| `npm run db:migrate` | Menjalankan migrasi Prisma (`prisma migrate dev`) |
| `npm run db:seed` | Menjalankan seeder database (`prisma db seed`) |
| `npx tsc --noEmit` | Pemeriksaan tipe TypeScript tanpa menghasilkan file output |

---

## 9. Deployment Produksi & CI/CD Independen

Repositori backend ini memiliki pipeline CI/CD mandiri melalui GitHub Actions di [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) yang terpisah dari repositori frontend.

### Alur Workflow GitHub Actions

- **Pemicu**: `push` ke branch `main` atau pemicu manual melalui `workflow_dispatch`.
- **Concurrency**: grup `deploy-backend` (`cancel-in-progress: false`) agar deployment berurutan dan tidak saling membatalkan.
- **Job 1 — `verify`** (Node.js 22 dengan cache npm):
  1. `npm ci`
  2. `npx prisma generate`
  3. `npx tsc --noEmit`
  4. `npm run build`
- **Job 2 — `deploy`** (`needs: verify`):
  - Terhubung via SSH ke VPS produksi menggunakan GitHub Secrets lalu menjalankan `/root/forum-alumni/deploy-backend.sh`.

### GitHub Secrets yang Dibutuhkan

Konfigurasikan secret berikut di **Settings → Secrets and variables → Actions** pada repositori `forum_alumni_si_backend`:

| Secret | Keterangan |
| :--- | :--- |
| `VPS_HOST` | Hostname atau alamat IP VPS produksi |
| `VPS_PORT` | Port SSH VPS |
| `VPS_USER` | Username SSH untuk deployment |
| `VPS_SSH_KEY` | Private key SSH khusus GitHub Actions (pasangan public key terdaftar di `authorized_keys` VPS) |

### Script Deploy di VPS (`/root/forum-alumni/deploy-backend.sh`)

Script deployment pada VPS (dijalankan otomatis oleh GitHub Actions atau manual via SSH sebagai fallback) melakukan langkah berikut secara idempoten tanpa menimpa `.env` maupun direktori `uploads/`:

1. Sinkronisasi kode terbaru dari `origin/main` (`git fetch origin main`, `git checkout main`, `git reset --hard origin/main`)
2. Instalasi dependensi produksi/build (`npm ci`)
3. Regenerasi Prisma Client (`npx prisma generate`)
4. Penerapan migrasi database produksi (`npx prisma migrate deploy`)
5. Kompilasi TypeScript (`npm run build`)
6. Restart proses PM2 (`pm2 restart forum-backend --update-env`)
7. Verifikasi health check lokal (`http://127.0.0.1:4000/health`); endpoint publik juga dapat dicek di `https://forum.vrgsptn.my.id/api/health`.
