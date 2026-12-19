import { Role } from "@prisma/client";

export const ALL_PERMISSIONS = [
  "admin.access",
  "registrations.read",
  "registrations.review",
  "users.read",
  "users.write",
  "users.delete",
  "users.role",
  "admins.manage",
  "permissions.manage",
  "requests.read",
  "requests.review",
  "reports.read",
  "reports.manage",
  "content.manage",
  "registry.read",
  "registry.write",
  "analytics.read",
  "export.data",
  "audit.read",
  "community.access",
  "threads.create",
  "jobs.create",
  "events.create",
] as const;

export type AppPermission = (typeof ALL_PERMISSIONS)[number];
export type AdminPermission = AppPermission;

export interface PermissionCatalogItem {
  key: AppPermission;
  label: string;
  description: string;
  group: string;
  scope: "ADMIN" | "COMMUNITY";
  dependencies?: AppPermission[];
}

export const PERMISSION_CATALOG: readonly PermissionCatalogItem[] = [
  {
    key: "admin.access",
    label: "Akses Console Admin",
    description: "Mengizinkan pengguna masuk ke portal khusus administrator (/admin).",
    group: "Akses & Konsol",
    scope: "ADMIN",
  },
  {
    key: "registrations.read",
    label: "Lihat Pendaftaran Alumni",
    description: "Melihat daftar pendaftar, dokumen KTM/ijazah, dan riwayat verifikasi.",
    group: "Pendaftaran & Verifikasi",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "registrations.review",
    label: "Review & Putuskan Verifikasi",
    description:
      "Mengubah status pendaftaran (Under Review, Needs Revision, Approved, Rejected) dan catatan internal.",
    group: "Pendaftaran & Verifikasi",
    scope: "ADMIN",
    dependencies: ["admin.access", "registrations.read"],
  },
  {
    key: "users.read",
    label: "Lihat Data Pengguna",
    description: "Melihat daftar lengkap akun alumni, mahasiswa, dan detail profilnya.",
    group: "Manajemen Pengguna",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "users.write",
    label: "Kelola & Tangguhkan Pengguna",
    description: "Menambah, menyunting, dan mengubah status aktif/suspend akun pengguna.",
    group: "Manajemen Pengguna",
    scope: "ADMIN",
    dependencies: ["admin.access", "users.read"],
  },
  {
    key: "users.delete",
    label: "Hapus Pengguna",
    description: "Menghapus akun pengguna secara permanen dari sistem.",
    group: "Manajemen Pengguna",
    scope: "ADMIN",
    dependencies: ["admin.access", "users.read"],
  },
  {
    key: "users.role",
    label: "Ubah Role Pengguna",
    description: "Mengubah peran pengguna antara alumni dan peran administrator.",
    group: "Manajemen Pengguna",
    scope: "ADMIN",
    dependencies: ["admin.access", "users.read"],
  },
  {
    key: "admins.manage",
    label: "Kelola Akun Admin",
    description: "Melihat daftar administrator dan membuat akun admin baru.",
    group: "Role & Perizinan",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "permissions.manage",
    label: "Kelola Matriks Hak Akses",
    description:
      "Mengatur izin default per role dan memberi/mencabut override izin per pengguna.",
    group: "Role & Perizinan",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "requests.read",
    label: "Lihat Pengajuan Perubahan Data",
    description: "Melihat pengajuan pembaruan profil, koreksi akademik, dan hapus akun.",
    group: "Pengajuan & Moderasi",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "requests.review",
    label: "Proses Pengajuan Perubahan Data",
    description: "Menyetujui atau menolak pengajuan perubahan data anggota.",
    group: "Pengajuan & Moderasi",
    scope: "ADMIN",
    dependencies: ["admin.access", "requests.read"],
  },
  {
    key: "reports.read",
    label: "Lihat Masukan & Laporan",
    description: "Melihat daftar masukan komunitas dan laporan penyalahgunaan.",
    group: "Pengajuan & Moderasi",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "reports.manage",
    label: "Tindaklanjuti Laporan",
    description: "Mengubah status investigasi dan menyelesaikan laporan penyalahgunaan.",
    group: "Pengajuan & Moderasi",
    scope: "ADMIN",
    dependencies: ["admin.access", "reports.read"],
  },
  {
    key: "content.manage",
    label: "Kelola Konten & Moderasi",
    description:
      "Mengelola pengumuman, kegiatan/peserta, moderasi lowongan, dan utas diskusi.",
    group: "Konten & Data Induk",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "registry.read",
    label: "Lihat Data Induk Akademik",
    description: "Melihat daftar NIM dan data induk akademik mahasiswa/alumni.",
    group: "Konten & Data Induk",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "registry.write",
    label: "Kelola Data Induk Akademik",
    description: "Menambah dan menghapus entri Data Induk Akademik (AcademicRegistry).",
    group: "Konten & Data Induk",
    scope: "ADMIN",
    dependencies: ["admin.access", "registry.read"],
  },
  {
    key: "analytics.read",
    label: "Lihat Ringkasan & Analitik",
    description: "Mengakses statistik overview, tren pendaftaran, dan laporan analitik.",
    group: "Laporan & Audit",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "export.data",
    label: "Ekspor Data Alumni",
    description: "Mengunduh laporan data alumni dalam format CSV dan Excel (.xlsx).",
    group: "Laporan & Audit",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "audit.read",
    label: "Lihat Audit Log",
    description: "Mengakses catatan aktivitas administrator dan perubahan sensitif sistem.",
    group: "Laporan & Audit",
    scope: "ADMIN",
    dependencies: ["admin.access"],
  },
  {
    key: "community.access",
    label: "Akses Portal Komunitas",
    description: "Mengakses beranda forum, direktori alumni, lowongan, dan pengumuman.",
    group: "Komunitas & Portal",
    scope: "COMMUNITY",
  },
  {
    key: "threads.create",
    label: "Buat Utas & Balasan Diskusi",
    description: "Membuat utas diskusi baru, membalas, serta memberi dukungan/bookmark.",
    group: "Komunitas & Portal",
    scope: "COMMUNITY",
    dependencies: ["community.access"],
  },
  {
    key: "jobs.create",
    label: "Bagikan Lowongan Kerja",
    description: "Mempublikasikan informasi lowongan kerja dan peluang magang.",
    group: "Komunitas & Portal",
    scope: "COMMUNITY",
    dependencies: ["community.access"],
  },
  {
    key: "events.create",
    label: "Buat Kegiatan Alumni",
    description: "Membuat agenda kegiatan komunitas bagi anggota terverifikasi.",
    group: "Komunitas & Portal",
    scope: "COMMUNITY",
    dependencies: ["community.access"],
  },
] as const;

const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

export const COMMUNITY_DEFAULT_PERMISSIONS: readonly AppPermission[] = [
  "community.access",
  "threads.create",
  "jobs.create",
  "events.create",
];

export const ADMIN_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.SUPER_ADMIN,
  Role.ADMIN_VERIFIKATOR,
  Role.ADMIN_OPERATOR,
  Role.ADMIN_VIEWER,
] as const;

export const EDITABLE_ROLES: readonly Role[] = [
  Role.ADMIN_VERIFIKATOR,
  Role.ADMIN_OPERATOR,
  Role.ADMIN_VIEWER,
  Role.ALUMNI,
] as const;

export const ROLE_METADATA: Record<
  Role,
  { label: string; description: string; isLocked: boolean }
> = {
  [Role.SUPER_ADMIN]: {
    label: "Super Admin",
    description:
      "Akses penuh ke seluruh fitur console admin, manajemen role/izin, dan komunitas.",
    isLocked: true,
  },
  [Role.ADMIN]: {
    label: "Administrator (Legacy)",
    description: "Peran administrator penuh (setara Super Admin).",
    isLocked: true,
  },
  [Role.ADMIN_VERIFIKATOR]: {
    label: "Verifikator",
    description:
      "Fokus meninjau pendaftaran alumni, verifikasi berkas KTM, dan data induk akademik.",
    isLocked: false,
  },
  [Role.ADMIN_OPERATOR]: {
    label: "Operator",
    description:
      "Mengelola akun pengguna, konten komunitas, moderasi lowongan, laporan, dan ekspor data.",
    isLocked: false,
  },
  [Role.ADMIN_VIEWER]: {
    label: "Viewer / Auditor",
    description:
      "Akses baca statistik, analitik, ekspor laporan, dan audit log tanpa hak ubah data.",
    isLocked: false,
  },
  [Role.ALUMNI]: {
    label: "Alumni & Mahasiswa",
    description:
      "Anggota komunitas yang dapat mengakses forum, direktori, lowongan, dan agenda setelah terverifikasi.",
    isLocked: false,
  },
};

export const DEFAULT_ROLE_PERMISSIONS_MAP: Record<Role, readonly AppPermission[]> = {
  [Role.ALUMNI]: [...COMMUNITY_DEFAULT_PERMISSIONS],
  [Role.ADMIN]: [...ALL_PERMISSIONS],
  [Role.SUPER_ADMIN]: [...ALL_PERMISSIONS],
  [Role.ADMIN_VERIFIKATOR]: [
    "admin.access",
    "registrations.read",
    "registrations.review",
    "users.read",
    "requests.read",
    "requests.review",
    "reports.read",
    "registry.read",
    "registry.write",
    "analytics.read",
    ...COMMUNITY_DEFAULT_PERMISSIONS,
  ],
  [Role.ADMIN_OPERATOR]: [
    "admin.access",
    "registrations.read",
    "users.read",
    "users.write",
    "content.manage",
    "requests.read",
    "requests.review",
    "reports.read",
    "reports.manage",
    "registry.read",
    "registry.write",
    "analytics.read",
    "export.data",
    ...COMMUNITY_DEFAULT_PERMISSIONS,
  ],
  [Role.ADMIN_VIEWER]: [
    "admin.access",
    "registrations.read",
    "users.read",
    "requests.read",
    "reports.read",
    "registry.read",
    "analytics.read",
    "export.data",
    "audit.read",
    ...COMMUNITY_DEFAULT_PERMISSIONS,
  ],
};

export function isValidPermission(value: string): value is AppPermission {
  return PERMISSION_SET.has(value);
}

export function isAdminRole(role: Role | string | undefined | null): boolean {
  if (!role) return false;
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

export function isSuperAdminRole(role: Role | string | undefined | null): boolean {
  return role === Role.SUPER_ADMIN || role === Role.ADMIN;
}

export function getRolePermissions(
  role: Role | string | undefined | null
): AppPermission[] {
  if (!role || !(role in DEFAULT_ROLE_PERMISSIONS_MAP)) {
    return [];
  }
  return [...DEFAULT_ROLE_PERMISSIONS_MAP[role as Role]];
}

export function hasPermission(
  perms: ReadonlySet<AppPermission> | readonly AppPermission[] | undefined | null,
  permission: AppPermission
): boolean {
  if (!perms) return false;
  if (perms instanceof Set) {
    return perms.has(permission);
  }
  return (perms as readonly AppPermission[]).includes(permission);
}
