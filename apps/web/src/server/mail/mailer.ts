import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/server/db/client";
import { devMailMessages } from "@/server/db/schema";
import { env, type ServerEnv } from "@/server/env";

export type MailMessage = { to: string; subject: string; text: string };

const globalForMail = globalThis as unknown as { atlasSmtp?: { key: string; transport: Transporter } };

/** Implicit TLS on 465 (or SMTP_SECURE=true); otherwise STARTTLS is required, never plaintext. */
export function smtpOptions(
  e: Pick<ServerEnv, "SMTP_HOST" | "SMTP_PORT" | "SMTP_SECURE" | "SMTP_USER" | "SMTP_PASSWORD">,
) {
  const secure = e.SMTP_SECURE ? e.SMTP_SECURE === "true" : e.SMTP_PORT === 465;
  return {
    host: e.SMTP_HOST,
    port: e.SMTP_PORT,
    secure,
    requireTLS: !secure,
    ...(e.SMTP_USER ? { auth: { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  };
}

function smtpTransport(): Transporter {
  const e = env();
  const options = smtpOptions(e);
  const key = JSON.stringify(options);
  if (globalForMail.atlasSmtp?.key !== key) {
    globalForMail.atlasSmtp = { key, transport: nodemailer.createTransport(options) };
  }
  return globalForMail.atlasSmtp.transport;
}

/**
 * Mail transport abstraction. "outbox" stores messages in the database so they can be read at
 * /dev/mailbox (development and tests only; env validation refuses it in production). "smtp" sends
 * through any SMTP provider (MAIL_FROM, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD).
 */
export async function sendMail(message: MailMessage): Promise<void> {
  const e = env();
  if (e.MAIL_TRANSPORT === "outbox") {
    await db().insert(devMailMessages).values(message);
    return;
  }
  await smtpTransport().sendMail({
    from: e.MAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
  });
}
