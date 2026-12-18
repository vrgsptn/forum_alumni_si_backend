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

function hasSmtpCredentials(): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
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
  if (env.NODE_ENV !== "test") {
    console.info(`[dev-outbox] Email queued for ${payload.to} | Subject: ${payload.subject}`);
    console.info(payload.text);
  }
}

async function sendMail(payload: MailPayload): Promise<void> {
  const shouldUseSmtp =
    env.MAIL_MODE === "smtp" || (env.MAIL_MODE !== "dev-outbox" && hasSmtpCredentials());

  if (shouldUseSmtp) {
    if (!hasSmtpCredentials()) {
      throw new Error("SMTP mode enabled without SMTP_HOST/SMTP_USER/SMTP_PASS");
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
    return;
  }

  await writeDevOutbox(payload);
}

export async function sendVerificationEmail(params: {
  to: string;
  fullName: string;
  otp: string;
  verificationUrl: string;
}): Promise<void> {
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
    <p>Halo <strong>${params.fullName}</strong>,</p>
    <p>Terima kasih telah mendaftar di Forum Alumni &amp; Mahasiswa Sistem Informasi Universitas Widyatama.</p>
    <p>Kode OTP verifikasi Anda: <strong style="font-size:18px;letter-spacing:2px;">${params.otp}</strong></p>
    <p>Atau klik tautan verifikasi berikut (berlaku 15 menit): <a href="${params.verificationUrl}">${params.verificationUrl}</a></p>
    <p>Jika Anda tidak merasa mendaftar, abaikan email ini.</p>
  `;

  await sendMail({ to: params.to, subject, text, html });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  fullName: string;
  resetUrl: string;
}): Promise<void> {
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
    <p>Halo <strong>${params.fullName}</strong>,</p>
    <p>Kami menerima permintaan reset password untuk akun Anda.</p>
    <p>Klik tautan berikut untuk mengatur ulang password Anda (berlaku 30 menit): <a href="${params.resetUrl}">${params.resetUrl}</a></p>
    <p>Jika Anda tidak meminta reset password, abaikan email ini.</p>
  `;

  await sendMail({ to: params.to, subject, text, html });
}
