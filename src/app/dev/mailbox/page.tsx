import { desc } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { AtlasLogo } from "@/components/brand";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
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
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <AtlasLogo />
        <Badge tone="warning">Development only</Badge>
      </div>
      <div>
        <h1 className="text-2xl font-bold">Dev mailbox</h1>
        <p className="text-muted-foreground text-sm">
          Emails captured by the outbox transport. Newest first. Not available in production.
        </p>
      </div>
      {messages.length ? (
        messages.map((m) => (
          <Card key={m.id} className="p-5" data-mail-to={m.to}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-bold">{m.subject}</p>
              <p className="text-muted-foreground text-xs">{timeAgo(m.createdAt)}</p>
            </div>
            <p className="text-muted-foreground text-sm">To: {m.to}</p>
            <pre className="mt-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
              {linkify(m.text)}
            </pre>
          </Card>
        ))
      ) : (
        <EmptyState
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
      <a key={i} href={part} className="text-accent underline">
        {part}
      </a>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
