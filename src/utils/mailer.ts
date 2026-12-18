import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import { env } from "../config/env";

interface MailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hasSmtpCredentials(): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function isDevOutboxForced(): boolean {
  return (
    process.env.NODE_ENV === "test" ||
    env.NODE_ENV === "test" ||
    process.env.MAIL_MODE?.toLowerCase() === "dev-outbox" ||
    env.MAIL_MODE === "dev-outbox"
  );
}

async function writeDevOutbox(payload: MailPayload): Promise<void> {
  const logsDir = path.resolve(process.cwd(), "logs");
  await fs.promises.mkdir(logsDir, { recursive: true });
  const logFile = path.join(logsDir, "dev-outbox.log");
  const entry = [
    "============================================================",
    `TIMESTAMP: ${new Date().toISOString()}`,
    `FROM: ${env.SMTP_FROM}`,
    `TO: ${payload.to}`,
    `SUBJECT: ${payload.subject}`,
    "TEXT:",
    payload.text,
    "============================================================",
    "",
  ].join("\n");

  await fs.promises.appendFile(logFile, entry, "utf8");
  if (process.env.NODE_ENV !== "test" && env.NODE_ENV !== "test") {
    console.info(`[dev-outbox] Email queued for ${payload.to} | Subject: ${payload.subject}`);
    console.info(payload.text);
  }
}

async function sendMail(payload: MailPayload): Promise<boolean> {
  try {
    const shouldUseSmtp =
      !isDevOutboxForced() &&
      (env.MAIL_MODE === "smtp" || hasSmtpCredentials());

    if (shouldUseSmtp) {
      if (!hasSmtpCredentials()) {
        console.error("SMTP mode enabled without SMTP_HOST/SMTP_USER/SMTP_PASS");
        return false;
      }
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      });
      await transporter.sendMail({
        from: env.SMTP_FROM,
        to: payload.to,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      });
      return true;
    }

    await writeDevOutbox(payload);
    return true;
  } catch (err) {
    console.error(`Failed to send email to ${payload.to}:`, err);
    return false;
  }
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  otp: string;
  verificationUrl: string;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const safeOtp = escapeHtml(params.otp);
  const safeUrl = escapeHtml(params.verificationUrl);

  const subject = "Verifikasi Email Akun Forum Alumni SI Widyatama";
  const text = [
    `Halo ${params.fullName},`,
    "",
    "Terima kasih telah mendaftar di Forum Alumni & Mahasiswa Sistem Informasi Universitas Widyatama.",
    `Kode OTP verifikasi Anda: ${params.otp}`,
    `Atau klik tautan verifikasi berikut (berlaku 15 menit): ${params.verificationUrl}`,
    "",
    "Jika Anda tidak merasa mendaftar, abaikan email ini.",
  ].join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Terima kasih telah mendaftar di Forum Alumni &amp; Mahasiswa Sistem Informasi Universitas Widyatama.</p>
    <p>Kode OTP verifikasi Anda: <strong style="font-size:18px;letter-spacing:2px;">${safeOtp}</strong></p>
    <p>Atau klik tautan verifikasi berikut (berlaku 15 menit): <a href="${safeUrl}">${safeUrl}</a></p>
    <p>Jika Anda tidak merasa mendaftar, abaikan email ini.</p>
  `;

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const safeUrl = escapeHtml(params.resetUrl);

  const subject = "Reset Password Akun Forum Alumni SI Widyatama";
  const text = [
    `Halo ${params.fullName},`,
    "",
    "Kami menerima permintaan reset password untuk akun Anda.",
    `Gunakan tautan berikut untuk mengatur ulang password Anda (berlaku 30 menit): ${params.resetUrl}`,
    "",
    "Jika Anda tidak meminta reset password, abaikan email ini.",
  ].join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Kami menerima permintaan reset password untuk akun Anda.</p>
    <p>Klik tautan berikut untuk mengatur ulang password Anda (berlaku 30 menit): <a href="${safeUrl}">${safeUrl}</a></p>
    <p>Jika Anda tidak meminta reset password, abaikan email ini.</p>
  `;

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendRegistrationReceivedEmail(params: {
  to: string;
  fullName: string;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const profileUrl = `${env.FRONTEND_URL}/profil`;
  const subject = "Pendaftaran Akun Forum Alumni SI Diterima — Menunggu Verifikasi";
  const text = [
    `Halo ${params.fullName},`,
    "",
    "Email Anda telah terverifikasi dan pendaftaran akun Forum Alumni SI Widyatama Anda telah kami terima.",
    "Karena data NIM belum cocok otomatis dengan induk akademik, tim verifikator kami akan meninjau berkas Anda.",
    `Pantau status pendaftaran Anda di: ${profileUrl}`,
  ].join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Email Anda telah terverifikasi dan pendaftaran akun Forum Alumni SI Widyatama Anda telah kami terima.</p>
    <p>Tim verifikator kami akan segera meninjau data dan dokumen keanggotaan Anda.</p>
    <p>Pantau status pendaftaran Anda di <a href="${escapeHtml(profileUrl)}">${escapeHtml(profileUrl)}</a>.</p>
  `;

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendRegistrationUnderReviewEmail(params: {
  to: string;
  fullName: string;
  note?: string | null;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const noteBlock = params.note ? `\nCatatan verifikator: ${params.note}` : "";
  const subject = "Pendaftaran Akun Forum Alumni SI Sedang Ditinjau";
  const text = [
    `Halo ${params.fullName},`,
    "",
    "Berkas verifikasi keanggotaan Anda saat ini sedang dalam proses peninjauan oleh tim verifikator.",
    noteBlock,
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Berkas verifikasi keanggotaan Anda saat ini sedang dalam proses peninjauan oleh tim verifikator.</p>
    ${params.note ? `<p><strong>Catatan:</strong> ${escapeHtml(params.note)}</p>` : ""}
  `;

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendRegistrationNeedsRevisionEmail(params: {
  to: string;
  fullName: string;
  reason: string;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const safeReason = escapeHtml(params.reason);
  const profileUrl = `${env.FRONTEND_URL}/profil`;

  const subject = "Perlu Revisi Berkas Verifikasi — Forum Alumni SI Widyatama";
  const text = [
    `Halo ${params.fullName},`,
    "",
    "Tim verifikator membutuhkan perbaikan/kelengkapan data atau dokumen verifikasi Anda.",
    `Catatan revisi: ${params.reason}`,
    `Silakan unggah ulang dokumen verifikasi Anda melalui: ${profileUrl}`,
  ].join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Tim verifikator membutuhkan perbaikan atau kelengkapan dokumen verifikasi Anda.</p>
    <p><strong>Catatan revisi:</strong> ${safeReason}</p>
    <p>Silakan unggah ulang dokumen Anda melalui <a href="${escapeHtml(profileUrl)}">${escapeHtml(profileUrl)}</a>.</p>
  `;

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendRegistrationApprovedEmail(params: {
  to: string;
  fullName: string;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const loginUrl = `${env.FRONTEND_URL}/login`;

  const subject = "Selamat! Keanggotaan Forum Alumni SI Anda Disetujui";
  const text = [
    `Halo ${params.fullName},`,
    "",
    "Selamat! Verifikasi keanggotaan Anda di Forum Alumni Sistem Informasi Universitas Widyatama telah disetujui.",
    `Anda dapat mengakses seluruh fitur komunitas di: ${loginUrl}`,
  ].join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Selamat! Verifikasi keanggotaan Anda di Forum Alumni Sistem Informasi Universitas Widyatama telah <strong>disetujui</strong>.</p>
    <p>Anda dapat mengakses seluruh fitur komunitas di <a href="${escapeHtml(loginUrl)}">${escapeHtml(loginUrl)}</a>.</p>
  `;

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendRegistrationRejectedEmail(params: {
  to: string;
  fullName: string;
  reason: string;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const safeReason = escapeHtml(params.reason);

  const subject = "Status Verifikasi Keanggotaan Forum Alumni SI Widyatama";
  const text = [
    `Halo ${params.fullName},`,
    "",
    "Mohon maaf, verifikasi keanggotaan Anda belum dapat disetujui.",
    `Alasan: ${params.reason}`,
    "Silakan hubungi admin program studi jika terdapat kekeliruan data.",
  ].join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Mohon maaf, verifikasi keanggotaan Anda belum dapat disetujui.</p>
    <p><strong>Alasan:</strong> ${safeReason}</p>
    <p>Silakan hubungi administrator Program Studi Sistem Informasi jika terdapat kekeliruan data.</p>
  `;

  return sendMail({ to: params.to, subject, text, html });
}

export async function sendChangeRequestReviewedEmail(params: {
  to: string;
  fullName: string;
  requestType: string;
  decision: "APPROVED" | "REJECTED";
  note?: string | null;
}): Promise<boolean> {
  const safeName = escapeHtml(params.fullName);
  const decisionLabel = params.decision === "APPROVED" ? "Disetujui" : "Ditolak";
  const safeType = escapeHtml(params.requestType);

  const subject = `Pengajuan Perubahan Data (${decisionLabel}) — Forum Alumni SI`;
  const text = [
    `Halo ${params.fullName},`,
    "",
    `Pengajuan perubahan data (${params.requestType}) Anda telah ${decisionLabel.toLowerCase()}.`,
    params.note ? `Catatan admin: ${params.note}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const html = `
    <p>Halo <strong>${safeName}</strong>,</p>
    <p>Pengajuan perubahan data (<strong>${safeType}</strong>) Anda telah <strong>${decisionLabel}</strong>.</p>
    ${params.note ? `<p><strong>Catatan admin:</strong> ${escapeHtml(params.note)}</p>` : ""}
  `;

  return sendMail({ to: params.to, subject, text, html });
}
