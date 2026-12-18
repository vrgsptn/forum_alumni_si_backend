# Backend API — Forum Alumni Sistem Informasi (Universitas Widyatama)

Layanan backend REST API standalone untuk portal **Forum Alumni Sistem Informasi Universitas Widyatama**. Berjalan terpisah di direktori saudara (`backend/`) berdampingan dengan aplikasi Next.js (`frontend/`), terhubung langsung ke basis data lokal **PostgreSQL (`forum_alumni_si`)** menggunakan **Prisma ORM**.

---

## 1. Arsitektur Proyek & Tech Stack

```text
WEB/
├── frontend/   # Next.js 16.5.0 (App Router, React 19, Tailwind CSS v4) -> :3000
│               # Mem-proxy /api/:path* ke backend via next.config.ts rewrites
└── backend/    # Express 5 + TypeScript + Prisma ORM + PostgreSQL -> :4000
```

- **Runtime & Framework**: Node.js, Express 5 (`express`), TypeScript 6
- **ORM & Database**: Prisma ORM 7 (`@prisma/client`, `@prisma/adapter-pg`) + PostgreSQL (`forum_alumni_si`)
- **Validasi & Keamanan**: Zod 4 (`zod`), `helmet`, `cors` (same-origin proxy + `credentials: true`), `express-rate-limit`, `cookie-parser`, `bcryptjs`
- **Upload & Ekspor**: `multer` (dokumen KTM/ijazah `.jpg/.jpeg/.png/.webp/.pdf` maks 5 MB), `exceljs` (ekspor `.xlsx` dan CSV UTF-8 BOM)
- **Email & Pengujian**: `nodemailer` (`SMTP_*` atau `MAIL_MODE=dev-outbox`), Vitest + Supertest (`vitest`, `supertest`)

---

## 2. Struktur Direktori

```text
backend/
├── prisma/
│   ├── schema.prisma          # Skema relasional 14 model PostgreSQL
│   ├── migrations/            # Migrasi SQL Prisma
│   └── seed.ts                # Seeder kategori, registry akademik, user, thread, dll.
├── src/
│   ├── config/                # env.ts (loader .env), db.ts (PrismaPg pool)
│   ├── middleware/            # auth.ts, errorHandler.ts, rateLimit.ts, upload.ts
│   ├── modules/
│   │   ├── admin/             # Statistik, Master Data CRUD, review KTM, registry, ekspor CSV/XLSX
│   │   ├── announcements/     # Pengumuman resmi prodi
│   │   ├── auth/              # Register, verify-email (OTP/link), login, logout, me, reset password
│   │   ├── categories/        # Kategori diskusi
│   │   ├── events/            # Kegiatan alumni & RSVP
│   │   ├── jobs/              # Lowongan kerja & rujukan alumni
│   │   ├── notifications/     # Notifikasi pengguna
│   │   ├── threads/           # Utas diskusi, balasan, upvote (support), bookmark
│   │   └── users/             # Profil saya (/me), ganti sandi, upload KTM, direktori alumni
│   ├── types/express.d.ts     # Augmentasi req.user & req.sessionId
│   ├── utils/                 # crypto.ts, mailer.ts, response.ts, serializers.ts, userSerializer.ts
│   ├── app.ts                 # Konfigurasi Express app & router mounting
│   └── server.ts              # HTTP entrypoint (:4000)
├── tests/
│   ├── auth-users.test.ts     # Integration test autentikasi, verifikasi kampus, profil, direktori
│   └── features-admin.test.ts # Integration test forum, komunitas, admin RBAC & ekspor
├── logs/                      # Berisi dev-outbox.log saat MAIL_MODE=dev-outbox
├── uploads/                   # Direktori penyimpanan berkas verifikasi KTM
├── .env.example               # Template variabel lingkungan
└── package.json
```

---

## 3. Setup Basis Data & Instalasi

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

Sesuaikan `DATABASE_URL` pada `.env` jika username/password/port PostgreSQL lokal berbeda, lalu jalankan migrasi dan seeder:

```bash
npm run db:migrate
npm run db:seed
```

---

## 4. Referensi Variabel Lingkungan (`.env.example`)

| Variabel | Nilai Default / Contoh | Keterangan |
| :--- | :--- | :--- |
| `PORT` | `4000` | Port server HTTP Express |
| `NODE_ENV` | `development` | Mode runtime (`development` / `production` / `test`) |
| `FRONTEND_URL` | `http://localhost:3000` | Origin frontend yang diizinkan oleh CORS |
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

## 5. Mode Pengiriman Email Verifikasi & Reset Password

Aplikasi mendukung dua mode mailer (`src/utils/mailer.ts`):

1. **`MAIL_MODE=dev-outbox` (Default pengembangan lokal)**  
   Setiap email verifikasi (kode OTP 6-digit dan tautan `/verify-email?token=...`) serta tautan reset kata sandi (`/reset-password?token=...`) ditulis ke berkas **`backend/logs/dev-outbox.log`** dalam format terstruktur tanpa memerlukan server SMTP eksternal.
2. **`MAIL_MODE=smtp` (Produksi / Staging)**  
   Menggunakan **Nodemailer** melalui konfigurasi `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, dan `SMTP_FROM`.

---

## 6. Ringkasan Data Seed (`prisma/seed.ts`)

Seeder bersifat idempoten dan mengisi 4 kategori diskusi, 11 entri `academic_registries`, 5 akun awal, 6 utas diskusi, 6 balasan, 3 acara, 3 lowongan kerja, 3 pengumuman, dan 3 notifikasi.

### Akun Seed Pengembangan & QA

| Peran / Status | Nama | NIM | Email | Status Verifikasi | Kata Sandi Seed |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Admin (`ADMIN`)** | Admin Prodi SI Widyatama | `1006000001` | `admin.si@widyatama.ac.id` | `VERIFIED` | `AdminWidyatama#2026` |
| **Alumni (`ALUMNI`)** | Raka Pradipta | `1906341820` | `raka.pradipta@widyatama.ac.id` | `VERIFIED` | `Widyatama#2026` |
| **Alumni (`ALUMNI`)** | Nadira Kusuma | `1606892140` | `nadira.kusuma@widyatama.ac.id` | `VERIFIED` | `Widyatama#2026` |
| **Mahasiswa (`STUDENT`)** | Dhamdani Putra | `2206412098` | `dhamdani.putra@widyatama.ac.id` | `VERIFIED` | `Widyatama#2026` |
| **Mahasiswa (`STUDENT`)** | Salsa Amalia | `2306512044` | `salsa.amalia@widyatama.ac.id` | `PENDING_REVIEW` | `Widyatama#2026` |

### Entri `AcademicRegistry` Khusus Uji Registrasi

- **NIM `2406999001`** (`Bima Nugraha`, `Universitas Widyatama`, `Sistem Informasi`, Angkatan `2024`, `STUDENT`) tersedia di tabel `academic_registries` **tanpa** akun di `users`, khusus untuk menguji alur registrasi mahasiswa baru dan auto-verifikasi setelah konfirmasi OTP email.

---

## 7. Daftar Perintah NPM

| Perintah | Deskripsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan dengan `tsx watch src/server.ts` di port `4000` |
| `npm run build` | Mengompilasi TypeScript ke direktori `dist/` (`tsc`) |
| `npm start` | Menjalankan hasil build produksi (`node dist/server.js`) |
| `npm test` | Menjalankan seluruh integration tests (`vitest run`) terhadap database PostgreSQL |
| `npm run db:migrate` | Menjalankan migrasi Prisma (`prisma migrate dev`) |
| `npm run db:seed` | Menjalankan seeder database (`prisma db seed`) |
| `npx tsc --noEmit` | Pemeriksaan tipe TypeScript tanpa menghasilkan file output |
