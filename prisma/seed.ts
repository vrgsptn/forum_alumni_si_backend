import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  AcademicStatus,
  AnnouncementCategory,
  EventFormat,
  PrismaClient,
  Role,
  VerificationStatus,
} from "@prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("Seeding database forum_alumni_si...");

  // 1. Seed Categories
  const categoriesData = [
    {
      slug: "karir-loker",
      name: "Karir & Loker",
      pastelBg: "#E1F3FE",
      pastelText: "#1F6C9F",
      sortOrder: 1,
    },
    {
      slug: "riset-skripsi",
      name: "Riset & Skripsi",
      pastelBg: "#EDF3EC",
      pastelText: "#346538",
      sortOrder: 2,
    },
    {
      slug: "reuni-angkatan",
      name: "Reuni Angkatan",
      pastelBg: "#FBF3DB",
      pastelText: "#956400",
      sortOrder: 3,
    },
    {
      slug: "tech-talk",
      name: "Tech Talk",
      pastelBg: "#FDEBEC",
      pastelText: "#9F2F2D",
      sortOrder: 4,
    },
  ];

  const categories: Record<string, { id: string; slug: string }> = {};
  for (const cat of categoriesData) {
    const saved = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        pastelBg: cat.pastelBg,
        pastelText: cat.pastelText,
        sortOrder: cat.sortOrder,
      },
      create: cat,
    });
    categories[cat.slug] = saved;
  }

  // 2. Seed AcademicRegistry (11 rows, including unregistered test student NIM 2406999001)
  const registryRows = [
    {
      nim: "1006000001",
      fullName: "Admin Prodi SI Widyatama",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2010,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "1906341820",
      fullName: "Raka Pradipta",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2019,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "1606892140",
      fullName: "Nadira Kusuma",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2016,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "2206412098",
      fullName: "Dhamdani Putra",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2022,
      academicStatus: AcademicStatus.STUDENT,
    },
    {
      nim: "1706210045",
      fullName: "Bagas Prakoso",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2017,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "1806310088",
      fullName: "Tiara Permatasari",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2018,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "2006410012",
      fullName: "Fajar Ramadhan",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2020,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "2106510033",
      fullName: "Aulia Rahmawati",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2021,
      academicStatus: AcademicStatus.STUDENT,
    },
    {
      nim: "2306610077",
      fullName: "Naufal Hakim",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2023,
      academicStatus: AcademicStatus.STUDENT,
    },
    {
      nim: "1506110019",
      fullName: "Citra Lestari",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2015,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "2406999001",
      fullName: "Bima Nugraha",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2024,
      academicStatus: AcademicStatus.STUDENT,
    },
  ];

  for (const row of registryRows) {
    await prisma.academicRegistry.upsert({
      where: { nim: row.nim },
      update: {
        fullName: row.fullName,
        university: row.university,
        studyProgram: row.studyProgram,
        cohortYear: row.cohortYear,
        academicStatus: row.academicStatus,
      },
      create: row,
    });
  }

  // 3. Seed 5 Accounts
  const now = new Date();
  const adminPasswordHash = await bcrypt.hash("AdminWidyatama#2026", 12);
  const defaultPasswordHash = await bcrypt.hash("Widyatama#2026", 12);

  const usersSeed = [
    {
      nim: "1006000001",
      email: "admin.si@widyatama.ac.id",
      passwordHash: adminPasswordHash,
      fullName: "Admin Prodi SI Widyatama",
      cohortYear: 2010,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Enterprise Information Systems",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ADMIN,
      roleTitle: "Koordinator Alumni & Kemahasiswaan SI",
      company: "Universitas Widyatama",
      bio: "Akun resmi administrator Program Studi Sistem Informasi Universitas Widyatama untuk verifikasi anggota, pengumuman resmi, dan moderasi forum.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.VERIFIED,
    },
    {
      nim: "1906341820",
      email: "raka.pradipta@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Raka Pradipta",
      cohortYear: 2019,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Enterprise Resource Planning",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "Product Systems Analyst",
      company: "Amartha",
      bio: "Alumni SI Angkatan 2019. Fokus pada sistem integrasi fintech mikro, analisis proses bisnis, dan mentoring mahasiswa tingkat akhir.",
      linkedinUrl: "https://linkedin.com/in/raka-pradipta",
      city: "Jakarta Selatan",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.VERIFIED,
    },
    {
      nim: "1606892140",
      email: "nadira.kusuma@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Nadira Kusuma",
      cohortYear: 2016,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Digital Business & Analytics",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "Principal Product Manager",
      company: "Bank Jago",
      bio: "Alumni SI Angkatan 2016. Memimpin pengembangan produk perbankan digital dan aktif berbagi peluang magang serta referral.",
      linkedinUrl: "https://linkedin.com/in/nadira-kusuma",
      city: "Jakarta Pusat",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.VERIFIED,
    },
    {
      nim: "2206412098",
      email: "dhamdani.putra@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Dhamdani Putra",
      cohortYear: 2022,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Information Systems Architecture",
      academicStatus: AcademicStatus.STUDENT,
      role: Role.ALUMNI,
      roleTitle: "Mahasiswa Aktif SI",
      company: "Universitas Widyatama",
      bio: "Mahasiswa SI Angkatan 2022 yang sedang mendalami arsitektur aplikasi web modern dan persiapan topik skripsi.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.VERIFIED,
    },
    {
      nim: "2306512044",
      email: "salsa.amalia@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Salsa Amalia",
      cohortYear: 2023,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Business Intelligence",
      academicStatus: AcademicStatus.STUDENT,
      role: Role.ALUMNI,
      roleTitle: "Mahasiswa Aktif SI",
      company: "Universitas Widyatama",
      bio: "Mahasiswa SI Angkatan 2023. Menunggu peninjauan dokumen KTM oleh admin prodi.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: false,
      verificationStatus: VerificationStatus.PENDING_REVIEW,
      verificationNote: "Menunggu verifikasi manual berkas KTM oleh admin.",
    },
  ];

  const usersByEmail: Record<string, { id: string; fullName: string }> = {};
  for (const u of usersSeed) {
    const saved = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        nim: u.nim,
        fullName: u.fullName,
        cohortYear: u.cohortYear,
        academicStatus: u.academicStatus,
        role: u.role,
        roleTitle: u.roleTitle,
        company: u.company,
        concentration: u.concentration,
        bio: u.bio,
        linkedinUrl: u.linkedinUrl,
        city: u.city,
        emailVerifiedAt: u.emailVerifiedAt,
        isVerified: u.isVerified,
        verificationStatus: u.verificationStatus,
        verificationNote: u.verificationNote,
      },
      create: u,
    });
    usersByEmail[u.email] = saved;
  }

  const admin = usersByEmail["admin.si@widyatama.ac.id"];
  const raka = usersByEmail["raka.pradipta@widyatama.ac.id"];
  const nadira = usersByEmail["nadira.kusuma@widyatama.ac.id"];
  const dhamdani = usersByEmail["dhamdani.putra@widyatama.ac.id"];

  // 4. Seed 6 Initial Threads + Replies (idempotent check by count)
  const existingThreadsCount = await prisma.thread.count();
  if (existingThreadsCount === 0) {
    const threadsData = [
      {
        authorId: nadira.id,
        categoryId: categories["karir-loker"].id,
        isPinned: true,
        title: "Tips Menembus Role Product Management & Systems Analyst untuk Fresh Graduate SI",
        body: "Halo rekan-rekan mahasiswa dan alumni SI Widyatama! Banyak yang bertanya bagaimana transisi dari latar belakang Sistem Informasi menuju role Product Manager atau Systems Analyst di industri fintech. Kunci utamanya ada pada kemampuan menerjemahkan kebutuhan bisnis menjadi spesifikasi sistem yang terukur, pemahaman dasar SQL/API, serta portofolio studi kasus produk nyata. Silakan tanyakan di kolom balasan jika ingin review CV atau diskusi persiapan interview.",
        replies: [
          {
            authorId: raka.id,
            content:
              "Setuju sekali Teh Nadira. Di Amartha juga kemampuan membuat ERD, sequence diagram, dan komunikasi lintas tim engineering-bisnis sangat terpakai saat onboarding.",
          },
          {
            authorId: dhamdani.id,
            content:
              "Terima kasih insight-nya Teh! Untuk portofolio studi kasus, apakah lebih baik membahas redesign fitur aplikasi existing atau membangun proyek tugas kuliah dari nol?",
          },
        ],
      },
      {
        authorId: dhamdani.id,
        categoryId: categories["riset-skripsi"].id,
        isPinned: false,
        title: "Diskusi Topik Skripsi: Evaluasi Adopsi ERP & Audit Tata Kelola COBIT 2019",
        body: "Selamat malam Akang/Teteh alumni. Saya berencana mengambil topik skripsi mengenai evaluasi tata kelola TI menggunakan framework COBIT 2019 pada UMKM di Bandung. Apakah ada alumni yang pernah meneliti topik serupa atau bersedia menjadi narasumber validasi kuesioner?",
        replies: [
          {
            authorId: raka.id,
            content:
              "Menarik sekali topiknya! Pastikan ruang lingkup domain EDM/APO-nya difokuskan ke 2-3 proses paling kritikal agar pengumpulan data tidak terlalu melebar.",
          },
        ],
      },
      {
        authorId: raka.id,
        categoryId: categories["tech-talk"].id,
        isPinned: false,
        title: "Arsitektur Event-Driven & Audit Trail untuk Sistem Keuangan Modern",
        body: "Dalam sistem pembayaran dan pembiayaan, konsistensi data dan jejak audit (audit trail) tidak bisa ditawar. Pada diskusi kali ini mari kita bahas pola outbox, idempotency key, dan pemisahan read/write model yang praktis diterapkan di tim berukuran menengah.",
        replies: [
          {
            authorId: nadira.id,
            content:
              "Topik penting banget, terutama soal idempotency key untuk mencegah double disbursement saat koneksi mobile user tidak stabil.",
          },
        ],
      },
      {
        authorId: admin.id,
        categoryId: categories["reuni-angkatan"].id,
        isPinned: true,
        title: "Persiapan Temu Alumni Akbar SI Widyatama & Pengisian Tracer Study 2026",
        body: "Kepada seluruh alumni Program Studi Sistem Informasi Universitas Widyatama lintas angkatan, kami mengundang partisipasi aktif dalam pendataan Tracer Study 2026 serta pembentukan panitia Temu Alumni Akbar di Kampus Cikutra.",
        replies: [
          {
            authorId: nadira.id,
            content:
              "Siap mendukung dari perwakilan angkatan 2016! Nanti kami bantu sebarkan ke grup alumni Jabodetabek juga.",
          },
        ],
      },
      {
        authorId: nadira.id,
        categoryId: categories["karir-loker"].id,
        isPinned: false,
        title: "Sharing Pengalaman Referral Program Magang Bersertifikat di Bank Digital",
        body: "Beberapa tim data dan product operations di ekosistem bank digital saat ini membuka program internship 6 bulan untuk mahasiswa semester 6 ke atas. Mahasiswa SI Widyatama yang sudah memiliki proyek analisis data atau dashboard BI sangat berpeluang.",
        replies: [],
      },
      {
        authorId: raka.id,
        categoryId: categories["riset-skripsi"].id,
        isPinned: false,
        title: "Referensi Dataset & Metodologi Penelitian Business Intelligence untuk Tugas Akhir",
        body: "Untuk adik-adik tingkat yang mengambil konsentrasi Business Intelligence, berikut beberapa pendekatan penelitian yang solid: perancangan data warehouse skema bintang, dashboard KPI operasional, hingga forecasting churn pelanggan.",
        replies: [
          {
            authorId: dhamdani.id,
            content:
              "Sangat membantu Kang Raka, terutama poin pemilihan metrik KPI agar tidak sekadar visualisasi grafik.",
          },
        ],
      },
    ];

    for (const t of threadsData) {
      const createdThread = await prisma.thread.create({
        data: {
          authorId: t.authorId,
          categoryId: t.categoryId,
          title: t.title,
          body: t.body,
          isPinned: t.isPinned,
        },
      });

      for (const reply of t.replies) {
        await prisma.threadReply.create({
          data: {
            threadId: createdThread.id,
            authorId: reply.authorId,
            content: reply.content,
          },
        });
      }

      // Add initial support/bookmark from Raka & Nadira for realism
      await prisma.threadSupport.create({
        data: { threadId: createdThread.id, userId: raka.id },
      });
    }
  }

  // 5. Seed 3 Events
  const existingEventsCount = await prisma.event.count();
  if (existingEventsCount === 0) {
    const eventsData = [
      {
        creatorId: admin.id,
        title: "Homecoming & Sharing Session Alumni SI Widyatama 2026",
        description:
          "Pertemuan tahunan alumni dan mahasiswa aktif Program Studi Sistem Informasi di Auditorium Gedung B Universitas Widyatama. Dilengkapi sesi networking karir dan pameran karya skripsi unggulan.",
        format: EventFormat.Luring,
        location: "Auditorium Gedung B, Kampus Universitas Widyatama, Bandung",
        eventDate: new Date("2026-10-17T09:00:00+07:00"),
      },
      {
        creatorId: nadira.id,
        title: "Bedah Karir: Product & Data Analytics di Industri Fintech",
        description:
          "Sesi diskusi daring interaktif membahas roadmap karir lulusan Sistem Informasi di perusahaan teknologi finansial, studi kasus PRD, dan tanya jawab langsung.",
        format: EventFormat.Daring,
        location: "Zoom Meeting (Tautan dikirim setelah RSVP)",
        eventDate: new Date("2026-09-26T19:30:00+07:00"),
      },
      {
        creatorId: raka.id,
        title: "Klinik Skripsi & Portofolio Sistem Informasi",
        description:
          "Mentoring hibrida bagi mahasiswa semester akhir bersama alumni praktisi untuk mempertajam rumusan masalah, perancangan arsitektur sistem, dan kesiapan sidang.",
        format: EventFormat.Hibrida,
        location: "Ruang Seminar FT Lt. 3 & Google Meet",
        eventDate: new Date("2026-10-03T13:00:00+07:00"),
      },
    ];

    for (const ev of eventsData) {
      const createdEvent = await prisma.event.create({ data: ev });
      await prisma.eventRsvp.create({
        data: {
          eventId: createdEvent.id,
          userId: raka.id,
          status: "GOING",
        },
      });
    }
  }

  // 6. Seed 3 Jobs
  const existingJobsCount = await prisma.jobPosting.count();
  if (existingJobsCount === 0) {
    await prisma.jobPosting.createMany({
      data: [
        {
          referrerId: raka.id,
          roleTitle: "Associate Systems Analyst",
          company: "Amartha Mikro Fintek",
          workMode: "Hybrid",
          location: "Jakarta Selatan",
          description:
            "Terbuka untuk alumni Sistem Informasi (0-2 tahun pengalaman). Bertanggung jawab menyusun BRD/FSD, pemetaan alur API integrasi mitra, serta UAT bersama tim engineering.",
          applicationUrl: "https://amartha.com/careers",
          isActive: true,
        },
        {
          referrerId: nadira.id,
          roleTitle: "Product Operations Specialist",
          company: "Bank Jago",
          workMode: "Hybrid",
          location: "Jakarta Pusat",
          description:
            "Mendukung analisis metrik adopsi fitur perbankan digital, manajemen insiden produk, dan koordinasi rilis lintas squad. Memahami SQL menjadi nilai tambah utama.",
          applicationUrl: "https://jago.com/id/karir",
          isActive: true,
        },
        {
          referrerId: admin.id,
          roleTitle: "Junior ERP Functional Consultant",
          company: "PT Solusi Sistem Nusantara",
          workMode: "Onsite",
          location: "Bandung",
          description:
            "Posisi full-time di Bandung untuk lulusan SI yang tertarik implementasi modul akuntansi, inventori, dan rantai pasok berbasis Odoo/SAP.",
          applicationUrl: "https://widyatama.ac.id/karir-si",
          isActive: true,
        },
      ],
    });
  }

  // 7. Seed 3 Announcements
  const existingAnnouncementsCount = await prisma.announcement.count();
  if (existingAnnouncementsCount === 0) {
    await prisma.announcement.createMany({
      data: [
        {
          authorId: admin.id,
          title: "Pembukaan Pendataan Tracer Study Alumni SI Tahun 2026",
          category: AnnouncementCategory.Akademik,
          body: "Seluruh alumni Program Studi Sistem Informasi Universitas Widyatama dimohon memperbarui data profil pekerjaan dan mengisi kuesioner Tracer Study guna mendukung akreditasi unggul program studi.",
          isPinned: true,
          publishedAt: new Date("2026-09-01T08:00:00+07:00"),
        },
        {
          authorId: admin.id,
          title: "Program Beasiswa S2 Riset Sistem Informasi & Sertifikasi Profesi",
          category: AnnouncementCategory.Beasiswa,
          body: "Informasi skema bantuan biaya sertifikasi kompetensi COBIT, Scrum, dan peluang beasiswa studi lanjut bagi alumni serta mahasiswa berprestasi semester akhir.",
          isPinned: false,
          publishedAt: new Date("2026-09-05T10:00:00+07:00"),
        },
        {
          authorId: admin.id,
          title: "Panduan Verifikasi Akun Mahasiswa & Alumni via KTM / Ijazah",
          category: AnnouncementCategory.Kemahasiswaan,
          body: "Bagi anggota yang NIM-nya belum tercatat otomatis di sistem registrasi akademik, silakan unggah foto KTM atau ijazah pada halaman Pengaturan Profil untuk proses verifikasi admin dalam 1x24 jam kerja.",
          isPinned: false,
          publishedAt: new Date("2026-09-10T09:00:00+07:00"),
        },
      ],
    });
  }

  // 8. Seed 3 Notifications for Raka
  const rakaNotifCount = await prisma.notification.count({
    where: { userId: raka.id },
  });
  if (rakaNotifCount === 0) {
    await prisma.notification.createMany({
      data: [
        {
          userId: raka.id,
          title: "Balasan baru di diskusi Anda",
          detail:
            "Nadira Kusuma membalas utas 'Arsitektur Event-Driven & Audit Trail untuk Sistem Keuangan Modern'.",
          linkUrl: "/forum",
          isRead: false,
        },
        {
          userId: raka.id,
          title: "Pengingat Agenda Komunitas",
          detail:
            "Homecoming & Sharing Session Alumni SI Widyatama 2026 akan berlangsung pada 17 Oktober 2026.",
          linkUrl: "/events",
          isRead: false,
        },
        {
          userId: raka.id,
          title: "Verifikasi Akun Alumni Selesai",
          detail:
            "Status keanggotaan Anda telah terverifikasi sebagai Alumni Sistem Informasi Universitas Widyatama.",
          linkUrl: "/profile",
          isRead: true,
        },
      ],
    });
  }

  console.log("Seeding completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
