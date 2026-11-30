import { IconMail } from "@tabler/icons-react";
import { desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { AtlasLogo } from "@/components/brand/atlas-logo";
import { StatusBadge } from "@/components/ui/badges";
import { EmptyState } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { db } from "@/server/db/client";
import { devMailMessages } from "@/server/db/schema";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dev mailbox", robots: { index: false } };

/** Local development only: shows mail captured by the outbox transport. 404 in production. */
export default async function DevMailboxPage() {
  if (env().NODE_ENV === "production" || env().MAIL_TRANSPORT !== "outbox") notFound();
  const messages = await db()
    .select()
    .from(devMailMessages)
    .orderBy(desc(devMailMessages.createdAt))
    .limit(25);
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex items-center justify-between">
        <AtlasLogo height={30} />
        <StatusBadge status="warning">development only</StatusBadge>
      </div>
      <div className="border-line mt-10 border-b pb-5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">Dev mailbox</h1>
        <p className="text-fg-2 mt-1">
          Emails captured by the outbox transport, newest first. Not available in production.
        </p>
      </div>
      {messages.length ? (
        <ul className="divide-line divide-y">
          {messages.map((m) => (
            <li key={m.id} className="py-6" data-mail-to={m.to}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium">{m.subject}</p>
                <p className="text-fg-muted text-xs">{timeAgo(m.createdAt)}</p>
              </div>
              <p className="text-fg-muted font-mono text-xs">to: {m.to}</p>
              <pre className="bg-surface border-line text-fg-2 mt-3 rounded border p-4 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
                {linkify(m.text)}
              </pre>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<IconMail />}
          title="No mail yet"
          description="Register an account or request a password reset to see messages here."
        />
      )}
    </main>
  );
}

function linkify(text: string) {
  return text.split(/(https?:\/\/\S+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} href={part} className="text-fg underline underline-offset-2">
        {part}
      </a>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
