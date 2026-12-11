import nodemailer from "nodemailer";

const SMTP_HOST = process.env.SMTP_HOST ?? "";
const SMTP_PORT = Number(process.env.SMTP_PORT ?? 587);
const SMTP_SECURE = process.env.SMTP_SECURE === "true";
const SMTP_USER = process.env.SMTP_USER ?? "";
const SMTP_PASS = process.env.SMTP_PASS ?? "";
const SMTP_FROM = process.env.SMTP_FROM ?? "no-reply@engineering.local";

let transporter: any = null;

function getTransporter(): any {
  if (!SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

export interface SendEmailResult {
  sent: boolean;
  reason?: string;
}

export async function sendEmail(to: string, subject: string, html: string, text = ""): Promise<SendEmailResult> {
  const t = getTransporter();
  if (!t) return { sent: false, reason: "smtp_not_configured" };
  try {
    await t.sendMail({ from: SMTP_FROM, to, subject, html, text });
    return { sent: true };
  } catch (e: any) {
    console.error("[notifier] email send failed:", e?.message ?? e);
    return { sent: false, reason: e?.message ?? "send_failed" };
  }
}
