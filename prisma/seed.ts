import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  AcademicStatus,
  AccountStatus,
  AnnouncementCategory,
  ChangeRequestStatus,
  ChangeRequestType,
  EventFormat,
  PrismaClient,
  ReportStatus,
  ReportTargetType,
  Role,
  SocialLinkPlatform,
  VerificationStatus,
} from "@prisma/client";
import { DEFAULT_ROLE_PERMISSIONS_MAP } from "../src/config/permissions";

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
      graduationYear: 2023,
      academicStatus: AcademicStatus.ALUMNI,
    },
    {
      nim: "1606892140",
      fullName: "Nadira Kusuma",
      university: "Universitas Widyatama",
      studyProgram: "Sistem Informasi",
      cohortYear: 2016,
      graduationYear: 2020,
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
        graduationYear: "graduationYear" in row ? row.graduationYear : null,
        academicStatus: row.academicStatus,
      },
      create: row,
    });
  }

  // 3. Seed RBAC Admins + Alumni/Students across all 5 VerificationStatuses + Suspended sample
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
      graduationYear: 2014,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Enterprise Information Systems",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.SUPER_ADMIN,
      roleTitle: "Koordinator Alumni & Kemahasiswaan SI",
      headline: "Koordinator Program Studi Sistem Informasi · Tata Kelola & Akreditasi | Universitas Widyatama",
      company: "Universitas Widyatama",
      bio: "Akun Super Admin resmi Program Studi Sistem Informasi Universitas Widyatama.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1006000002",
      email: "verifikator.si@widyatama.ac.id",
      passwordHash: adminPasswordHash,
      fullName: "Verifikator Keanggotaan SI",
      cohortYear: 2012,
      graduationYear: 2016,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Information Systems Governance",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ADMIN_VERIFIKATOR,
      roleTitle: "Verifikator Akademik & Alumni SI",
      company: "Universitas Widyatama",
      bio: "Tim verifikator pendaftaran, pencocokan NIM, dan dokumen KTM/Ijazah.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1006000003",
      email: "operator.si@widyatama.ac.id",
      passwordHash: adminPasswordHash,
      fullName: "Operator Komunitas SI",
      cohortYear: 2014,
      graduationYear: 2018,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Digital Business & Analytics",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ADMIN_OPERATOR,
      roleTitle: "Operator Operasional & Moderasi Konten",
      company: "Universitas Widyatama",
      bio: "Mengelola pengumuman, agenda alumni, moderasi lowongan, dan laporan komunitas.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1006000004",
      email: "viewer.si@widyatama.ac.id",
      passwordHash: adminPasswordHash,
      fullName: "Auditor & Viewer Prodi SI",
      cohortYear: 2011,
      graduationYear: 2015,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Enterprise Information Systems",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ADMIN_VIEWER,
      roleTitle: "Ketua Program Studi / Auditor SI",
      company: "Universitas Widyatama",
      bio: "Akses baca analitik, statistik alumni, ekspor laporan, dan audit log.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1906341820",
      email: "raka.pradipta@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Raka Pradipta",
      cohortYear: 2019,
      graduationYear: 2023,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Enterprise Resource Planning",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "Product Systems Analyst",
      headline: "Product Systems Analyst at Amartha | Ex-ERP Intern | SI Widyatama '19 · Fintech & API Integration",
      company: "Amartha",
      bio: "Alumni SI Angkatan 2019. Fokus pada sistem integrasi fintech mikro, analisis proses bisnis, dan mentoring mahasiswa tingkat akhir.",
      linkedinUrl: "https://linkedin.com/in/raka-pradipta",
      city: "Jakarta Selatan",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1606892140",
      email: "nadira.kusuma@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Nadira Kusuma",
      cohortYear: 2016,
      graduationYear: 2020,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Digital Business & Analytics",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "Principal Product Manager",
      headline: "Principal Product Manager at Bank Jago | Digital Banking & Product Analytics | SI Widyatama '16",
      company: "Bank Jago",
      bio: "Alumni SI Angkatan 2016. Memimpin pengembangan produk perbankan digital dan aktif berbagi peluang magang serta referral.",
      linkedinUrl: "https://linkedin.com/in/nadira-kusuma",
      city: "Jakarta Pusat",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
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
      headline: "Mahasiswa Sistem Informasi '22 | Web Engineering, Arsitektur Sistem & COBIT 2019",
      company: "Universitas Widyatama",
      bio: "Mahasiswa SI Angkatan 2022 yang sedang mendalami arsitektur aplikasi web modern dan persiapan topik skripsi.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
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
      headline: "Mahasiswa Sistem Informasi '22 | Web Engineering, Arsitektur Sistem & COBIT 2019",
      company: "Universitas Widyatama",
      bio: "Mahasiswa SI Angkatan 2023. Menunggu peninjauan dokumen KTM oleh admin prodi.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: false,
      verificationStatus: VerificationStatus.PENDING,
      verificationNote: "Menunggu verifikasi manual berkas KTM oleh admin.",
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1706210045",
      email: "bagas.prakoso@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Bagas Prakoso",
      cohortYear: 2017,
      graduationYear: 2021,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Enterprise Resource Planning",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "ERP Implementation Specialist",
      company: "PT Mitra Solusi Integrasi",
      bio: "Alumni SI Angkatan 2017.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: false,
      verificationStatus: VerificationStatus.UNDER_REVIEW,
      verificationNote: "Sedang diverifikasi oleh tim verifikator akademik.",
      internalAdminNote: "Cek kesesuaian transkrip ijazah 2021.",
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1806310088",
      email: "tiara.permatasari@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Tiara Permatasari",
      cohortYear: 2018,
      graduationYear: 2022,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Digital Business & Analytics",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "Business Analyst",
      company: "Evermos",
      bio: "Alumni SI Angkatan 2018.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: false,
      verificationStatus: VerificationStatus.NEEDS_REVISION,
      verificationNote:
        "Foto ijazah/KTM kurang terbaca, mohon unggah ulang dokumen yang lebih jelas.",
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "2006410012",
      email: "fajar.ramadhan@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Fajar Ramadhan",
      cohortYear: 2020,
      graduationYear: 2024,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Information Systems Architecture",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "Backend Developer",
      company: "Startup Bandung",
      bio: "Alumni SI Angkatan 2020.",
      city: "Bandung",
      emailVerifiedAt: now,
      isVerified: false,
      verificationStatus: VerificationStatus.REJECTED,
      verificationNote:
        "Data NIM dan nama pada dokumen tidak cocok dengan catatan akademik.",
      accountStatus: AccountStatus.ACTIVE,
      isActive: true,
    },
    {
      nim: "1506110019",
      email: "citra.lestari@widyatama.ac.id",
      passwordHash: defaultPasswordHash,
      fullName: "Citra Lestari",
      cohortYear: 2015,
      graduationYear: 2019,
      university: "Universitas Widyatama",
      faculty: "Fakultas Teknik",
      studyProgram: "Sistem Informasi",
      concentration: "Business Intelligence",
      academicStatus: AcademicStatus.ALUMNI,
      role: Role.ALUMNI,
      roleTitle: "Data Governance Specialist",
      company: "PT Nusantara Digital",
      bio: "Alumni SI Angkatan 2015.",
      city: "Jakarta",
      emailVerifiedAt: now,
      isVerified: true,
      verificationStatus: VerificationStatus.APPROVED,
      accountStatus: AccountStatus.SUSPENDED,
      suspendReason: "Pelanggaran pedoman komunitas (promosi berulang).",
      suspendedAt: now,
      isActive: false,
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
        graduationYear: "graduationYear" in u ? u.graduationYear : null,
        academicStatus: u.academicStatus,
        role: u.role,
        roleTitle: u.roleTitle,
        headline: "headline" in u ? u.headline : null,
        company: u.company,
        concentration: u.concentration,
        bio: u.bio,
        linkedinUrl: "linkedinUrl" in u ? u.linkedinUrl : null,
        city: u.city,
        emailVerifiedAt: u.emailVerifiedAt,
        isVerified: u.isVerified,
        verificationStatus: u.verificationStatus,
        verificationNote: "verificationNote" in u ? u.verificationNote : null,
        internalAdminNote: "internalAdminNote" in u ? u.internalAdminNote : null,
        accountStatus: u.accountStatus,
        suspendReason: "suspendReason" in u ? u.suspendReason : null,
        suspendedAt: "suspendedAt" in u ? u.suspendedAt : null,
        isActive: u.isActive,
      },
      create: u,
    });
    usersByEmail[u.email] = saved;
  }

  const admin = usersByEmail["admin.si@widyatama.ac.id"];
  const verifikator = usersByEmail["verifikator.si@widyatama.ac.id"];
  const operator = usersByEmail["operator.si@widyatama.ac.id"];
  const raka = usersByEmail["raka.pradipta@widyatama.ac.id"];
  const nadira = usersByEmail["nadira.kusuma@widyatama.ac.id"];
  const dhamdani = usersByEmail["dhamdani.putra@widyatama.ac.id"];
  const salsa = usersByEmail["salsa.amalia@widyatama.ac.id"];
  const bagas = usersByEmail["bagas.prakoso@widyatama.ac.id"];
  const tiara = usersByEmail["tiara.permatasari@widyatama.ac.id"];
  const fajar = usersByEmail["fajar.ramadhan@widyatama.ac.id"];
  const citra = usersByEmail["citra.lestari@widyatama.ac.id"];

  // 3b. Seed social links (idempotent per userId + label)
  const socialLinksSeed: Array<{
    user: { id: string; fullName: string };
    platform: SocialLinkPlatform;
    label: string;
    url: string;
    displayOrder: number;
  }> = [
    {
      user: raka,
      platform: SocialLinkPlatform.LINKEDIN,
      label: "LinkedIn – Raka Pradipta",
      url: "https://linkedin.com/in/raka-pradipta",
      displayOrder: 1,
    },
    {
      user: raka,
      platform: SocialLinkPlatform.PORTFOLIO,
      label: "Portofolio Pribadi",
      url: "https://raka-pradipta.dev",
      displayOrder: 2,
    },
    {
      user: raka,
      platform: SocialLinkPlatform.INSTAGRAM,
      label: "Instagram",
      url: "https://instagram.com/raka.pradipta",
      displayOrder: 3,
    },
    {
      user: raka,
      platform: SocialLinkPlatform.GITHUB,
      label: "GitHub",
      url: "https://github.com/rakapradipta",
      displayOrder: 4,
    },
    {
      user: nadira,
      platform: SocialLinkPlatform.LINKEDIN,
      label: "LinkedIn – Nadira Kusuma",
      url: "https://linkedin.com/in/nadira-kusuma",
      displayOrder: 1,
    },
    {
      user: nadira,
      platform: SocialLinkPlatform.WEBSITE,
      label: "Catatan Produk Nadira",
      url: "https://nadira-kusuma.dev",
      displayOrder: 2,
    },
    {
      user: nadira,
      platform: SocialLinkPlatform.INSTAGRAM,
      label: "Instagram",
      url: "https://instagram.com/nadirakusuma",
      displayOrder: 3,
    },
    {
      user: dhamdani,
      platform: SocialLinkPlatform.GITHUB,
      label: "GitHub",
      url: "https://github.com/dhamdani-putra",
      displayOrder: 1,
    },
    {
      user: dhamdani,
      platform: SocialLinkPlatform.WEBSITE,
      label: "Blog Skripsi",
      url: "https://dhamdani-putra.dev/skripsi",
      displayOrder: 2,
    },
  ];

  for (const sl of socialLinksSeed) {
    const existing = await prisma.userSocialLink.findFirst({
      where: {
        userId: sl.user.id,
        url: sl.url,
      },
      select: { id: true },
    });
    if (!existing) {
      await prisma.userSocialLink.create({
        data: {
          userId: sl.user.id,
          platform: sl.platform,
          label: sl.label,
          url: sl.url,
          displayOrder: sl.displayOrder,
        },
      });
    }
  }

  // 3c. Seed certificates (idempotent per userId + name + issuer)
  const certificatesSeed = [
    {
      user: raka,
      name: "AWS Certified Cloud Practitioner",
      issuer: "Amazon Web Services (AWS)",
      issueDate: new Date("2024-03-15T00:00:00Z"),
      expiryDate: new Date("2027-03-15T00:00:00Z"),
      credentialId: "AWS-CCP-2024-0891",
      credentialUrl: "https://www.credly.com/badges/raka-aws-ccp",
      description: "Pemahaman fundamental layanan cloud AWS, keamanan, arsitektur, dan model biaya untuk sistem fintech.",
      displayOrder: 1,
    },
    {
      user: raka,
      name: "Sertifikasi Kompetensi Junior System Analyst",
      issuer: "BNSP (Badan Nasional Sertifikasi Profesi)",
      issueDate: new Date("2023-07-20T00:00:00Z"),
      expiryDate: new Date("2026-07-20T00:00:00Z"),
      credentialId: "BNSP-SI-62109-2023",
      credentialUrl: "https://bnsp.go.id/verifikasi/BNSP-SI-62109-2023",
      description: "Uji kompetensi nasional analisis kebutuhan sistem informasi, pemodelan UML/ERD, dan dokumentasi spesifikasi.",
      displayOrder: 2,
    },
    {
      user: nadira,
      name: "Professional Scrum Product Owner I (PSPO I)",
      issuer: "Scrum.org",
      issueDate: new Date("2022-11-10T00:00:00Z"),
      expiryDate: null,
      credentialId: "SCRUM-PSPO-774312",
      credentialUrl: "https://www.scrum.org/certificates/774312",
      description: "Penguasaan manajemen backlog produk, prioritas nilai bisnis, dan kepemimpinan agile lintas squad.",
      displayOrder: 1,
    },
    {
      user: nadira,
      name: "Google Data Analytics Professional Certificate",
      issuer: "Google / Coursera",
      issueDate: new Date("2021-08-05T00:00:00Z"),
      expiryDate: null,
      credentialId: "GOOGLE-DA-2021-5521",
      credentialUrl: "https://coursera.org/verify/professional-cert/nadira-gda",
      description: "Analisis data end-to-end menggunakan SQL, spreadsheet, R, dan visualisasi Tableau untuk keputusan produk.",
      displayOrder: 2,
    },
    {
      user: dhamdani,
      name: "Belajar Dasar Pemrograman Web & Backend Pemula",
      issuer: "Dicoding Indonesia",
      issueDate: new Date("2024-09-01T00:00:00Z"),
      expiryDate: new Date("2027-09-01T00:00:00Z"),
      credentialId: "DICODING-BE-99124",
      credentialUrl: "https://www.dicoding.com/certificates/DICODING-BE-99124",
      description: "Membangun RESTful API terstruktur dengan Node.js dan praktik dasar pengujian aplikasi web.",
      displayOrder: 1,
    },
    {
      user: admin,
      name: "COBIT 2019 Foundation Certificate",
      issuer: "ISACA",
      issueDate: new Date("2023-02-12T00:00:00Z"),
      expiryDate: null,
      credentialId: "ISACA-COBIT-2023-1102",
      credentialUrl: "https://www.isaca.org/credentialing/cobit",
      description: "Kerangka tata kelola dan manajemen teknologi informasi enterprise untuk institusi pendidikan dan industri.",
      displayOrder: 1,
    },
  ];

  for (const cert of certificatesSeed) {
    const existing = await prisma.userCertificate.findFirst({
      where: {
        userId: cert.user.id,
        name: cert.name,
        issuer: cert.issuer,
      },
      select: { id: true },
    });
    if (!existing) {
      await prisma.userCertificate.create({
        data: {
          userId: cert.user.id,
          name: cert.name,
          issuer: cert.issuer,
          issueDate: cert.issueDate,
          expiryDate: cert.expiryDate,
          credentialId: cert.credentialId,
          credentialUrl: cert.credentialUrl,
          description: cert.description,
          displayOrder: cert.displayOrder,
        },
      });
    }
  }

  // 3d. Seed work experiences (idempotent per userId + title + company)
  const experiencesSeed = [
    {
      user: raka,
      title: "Product Systems Analyst",
      company: "Amartha Mikro Fintek",
      employmentType: "Full-time",
      location: "Jakarta Selatan (Hybrid)",
      startDate: new Date("2023-09-01T00:00:00Z"),
      endDate: null,
      isCurrent: true,
      description:
        "Merancang spesifikasi teknis API integrasi mitra perbankan, menyusun BRD/FSD, dan memimpin sesi UAT untuk layanan pembiayaan mikro.",
      displayOrder: 1,
    },
    {
      user: raka,
      title: "ERP Business Analyst Intern",
      company: "PT Telkom Indonesia (Persero) Tbk",
      employmentType: "Magang",
      location: "Bandung",
      startDate: new Date("2022-07-01T00:00:00Z"),
      endDate: new Date("2023-01-31T00:00:00Z"),
      isCurrent: false,
      description:
        "Membantu pemetaan proses bisnis As-Is/To-Be serta dokumentasi pengujian modul keuangan dan pengadaan.",
      displayOrder: 2,
    },
    {
      user: nadira,
      title: "Principal Product Manager",
      company: "Bank Jago",
      employmentType: "Full-time",
      location: "Jakarta Pusat (Hybrid)",
      startDate: new Date("2022-04-01T00:00:00Z"),
      endDate: null,
      isCurrent: true,
      description:
        "Memimpin strategi produk ekosistem tabungan digital dan kolaborasi lintas tim engineering, design, risk, dan data.",
      displayOrder: 1,
    },
    {
      user: nadira,
      title: "Associate Product Manager",
      company: "Tokopedia",
      employmentType: "Full-time",
      location: "Jakarta Selatan",
      startDate: new Date("2020-08-01T00:00:00Z"),
      endDate: new Date("2022-03-31T00:00:00Z"),
      isCurrent: false,
      description:
        "Mengelola fitur analitik seller dan optimasi alur onboarding merchant UMKM menggunakan eksperimen A/B dan SQL.",
      displayOrder: 2,
    },
    {
      user: dhamdani,
      title: "Asisten Laboratorium Basis Data",
      company: "Program Studi Sistem Informasi Universitas Widyatama",
      employmentType: "Part-time",
      location: "Bandung",
      startDate: new Date("2024-02-01T00:00:00Z"),
      endDate: null,
      isCurrent: true,
      description:
        "Mendampingi praktikum perancangan ERD, normalisasi, dan query PostgreSQL bagi mahasiswa angkatan 2023.",
      displayOrder: 1,
    },
  ];

  for (const exp of experiencesSeed) {
    const existing = await prisma.userExperience.findFirst({
      where: {
        userId: exp.user.id,
        title: exp.title,
        company: exp.company,
      },
      select: { id: true },
    });
    if (!existing) {
      await prisma.userExperience.create({
        data: {
          userId: exp.user.id,
          title: exp.title,
          company: exp.company,
          employmentType: exp.employmentType,
          location: exp.location,
          startDate: exp.startDate,
          endDate: exp.endDate,
          isCurrent: exp.isCurrent,
          description: exp.description,
          displayOrder: exp.displayOrder,
        },
      });
    }
  }

  // 3e. Seed skills (idempotent by @@unique([userId, name]))
  const skillsSeed: Array<{ user: { id: string; fullName: string }; names: string[] }> = [
    {
      user: raka,
      names: [
        "Systems Analysis",
        "SQL & PostgreSQL",
        "REST API Design",
        "BPMN & UML",
        "ERP (SAP/Odoo)",
        "Agile/Scrum",
        "AWS Cloud",
      ],
    },
    {
      user: nadira,
      names: [
        "Product Management",
        "Product Analytics",
        "SQL",
        "User Research",
        "Scrum & OKR",
        "A/B Testing",
        "Fintech",
      ],
    },
    {
      user: dhamdani,
      names: [
        "TypeScript",
        "Node.js",
        "PostgreSQL",
        "COBIT 2019",
        "React/Next.js",
        "Git",
      ],
    },
    {
      user: admin,
      names: [
        "IT Governance",
        "COBIT 2019",
        "Enterprise Architecture",
        "Tracer Study Analytics",
      ],
    },
  ];

  for (const entry of skillsSeed) {
    const rows = entry.names.map((name, idx) => ({
      userId: entry.user.id,
      name,
      displayOrder: idx + 1,
    }));
    await prisma.userSkill.createMany({
      data: rows,
      skipDuplicates: true,
    });
  }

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

  // 9. Seed RegistrationStatusHistory, ProfileChangeRequest, UserReport, AuditLog
  const historyCount = await prisma.registrationStatusHistory.count();
  if (historyCount === 0) {
    await prisma.registrationStatusHistory.createMany({
      data: [
        {
          userId: raka.id,
          fromStatus: VerificationStatus.PENDING,
          toStatus: VerificationStatus.APPROVED,
          changedById: admin.id,
          reason: "Cocok otomatis dengan AcademicRegistry.",
        },
        {
          userId: salsa.id,
          fromStatus: null,
          toStatus: VerificationStatus.PENDING,
          reason: "Menunggu peninjauan dokumen KTM oleh verifikator.",
        },
        {
          userId: bagas.id,
          fromStatus: VerificationStatus.PENDING,
          toStatus: VerificationStatus.UNDER_REVIEW,
          changedById: verifikator.id,
          reason: "Berkas sedang diperiksa silang dengan arsip prodi.",
          internalNote: "Cek kesesuaian transkrip ijazah 2021.",
        },
        {
          userId: tiara.id,
          fromStatus: VerificationStatus.UNDER_REVIEW,
          toStatus: VerificationStatus.NEEDS_REVISION,
          changedById: verifikator.id,
          reason:
            "Foto ijazah/KTM kurang terbaca, mohon unggah ulang dokumen yang lebih jelas.",
        },
        {
          userId: fajar.id,
          fromStatus: VerificationStatus.UNDER_REVIEW,
          toStatus: VerificationStatus.REJECTED,
          changedById: verifikator.id,
          reason: "Data NIM dan nama pada dokumen tidak cocok dengan catatan akademik.",
        },
      ],
    });
  }

  const changeReqCount = await prisma.profileChangeRequest.count();
  if (changeReqCount === 0) {
    await prisma.profileChangeRequest.createMany({
      data: [
        {
          userId: raka.id,
          type: ChangeRequestType.ACADEMIC_CORRECTION,
          payload: { graduationYear: 2023, concentration: "Enterprise Resource Planning" },
          reason: "Penyesuaian tahun kelulusan resmi sesuai SK Yudisium.",
          status: ChangeRequestStatus.PENDING,
        },
        {
          userId: nadira.id,
          type: ChangeRequestType.PROFILE_UPDATE,
          payload: { roleTitle: "VP of Product", company: "Bank Jago" },
          reason: "Pembaruan jabatan terbaru untuk direktori alumni.",
          status: ChangeRequestStatus.APPROVED,
          reviewedById: operator.id,
          reviewNote: "Disetujui sesuai data LinkedIn terverifikasi.",
          reviewedAt: now,
        },
      ],
    });
  }

  const reportCount = await prisma.userReport.count();
  if (reportCount === 0) {
    await prisma.userReport.createMany({
      data: [
        {
          reporterId: dhamdani.id,
          targetType: ReportTargetType.GENERAL_FEEDBACK,
          subject: "Usulan Kategori Diskusi Sertifikasi Cloud & ERP",
          description:
            "Mohon ditambahkan subtopik atau panduan khusus mengenai sertifikasi AWS/SAP untuk mahasiswa tingkat akhir.",
          status: ReportStatus.OPEN,
        },
        {
          reporterId: raka.id,
          targetType: ReportTargetType.USER,
          targetId: citra.id,
          subject: "Dugaan promosi berulang di komentar diskusi",
          description:
            "Akun memposting tautan promosi komersial berulang yang tidak relevan dengan topik diskusi.",
          status: ReportStatus.RESOLVED,
          assignedToId: operator.id,
          resolutionNote: "Akun telah ditinjau dan ditangguhkan oleh operator.",
          resolvedAt: now,
        },
      ],
    });
  }

  const auditCount = await prisma.auditLog.count();
  if (auditCount === 0) {
    await prisma.auditLog.createMany({
      data: [
        {
          actorId: admin.id,
          actorEmail: "admin.si@widyatama.ac.id",
          actorRole: Role.SUPER_ADMIN,
          action: "SEED_RBAC_INIT",
          targetType: "SYSTEM",
          summary: "Inisialisasi struktur 4-role RBAC dan data tata kelola alumni.",
        },
        {
          actorId: verifikator.id,
          actorEmail: "verifikator.si@widyatama.ac.id",
          actorRole: Role.ADMIN_VERIFIKATOR,
          action: "REGISTRATION_STATUS_UPDATED",
          targetType: "USER",
          targetId: tiara.id,
          summary: "Mengubah status verifikasi Tiara Permatasari menjadi NEEDS_REVISION.",
        },
        {
          actorId: operator.id,
          actorEmail: "operator.si@widyatama.ac.id",
          actorRole: Role.ADMIN_OPERATOR,
          action: "USER_SUSPENDED",
          targetType: "USER",
          targetId: citra.id,
          summary: "Menangguhkan akun Citra Lestari karena pelanggaran pedoman komunitas.",
        },
      ],
    });
  }

  // 10. Seed default role_permissions ONLY when table is completely empty
  const rolePermissionsCount = await prisma.rolePermission.count();
  if (rolePermissionsCount === 0) {
    const rolePermRows: Array<{ role: Role; permission: string }> = [];
    for (const role of Object.values(Role)) {
      for (const permission of DEFAULT_ROLE_PERMISSIONS_MAP[role]) {
        rolePermRows.push({ role, permission });
      }
    }
    await prisma.rolePermission.createMany({
      data: rolePermRows,
      skipDuplicates: true,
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
