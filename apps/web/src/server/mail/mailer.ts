import { db } from "@/server/db/client";
import { devMailMessages } from "@/server/db/schema";
import { env } from "@/server/env";

export type MailMessage = { to: string; subject: string; text: string };

/**
 * Mail transport abstraction. v0.1 ships only the development "outbox" transport, which stores
 * messages in the database so they can be read at /dev/mailbox. Env validation refuses it in
 * production; an SMTP/provider transport is a Milestone 1 backlog item.
 */
export async function sendMail(message: MailMessage): Promise<void> {
  const transport = env().MAIL_TRANSPORT;
  if (transport === "outbox") {
    await db().insert(devMailMessages).values(message);
    return;
  }
  throw new Error(`Mail transport "${transport}" is not implemented`);
}
