"use client";

import { LoaderCircle, MessageSquare } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Input, Mono } from "@/components/ui/primitives";
import { ApiError, architectureApi, type Decision } from "./api";

const KIND: Record<string, string> = {
  approve_requirements: "approved the requirements",
  generate: "generated alternatives",
  rescore: "re-ranked alternatives",
  select: "selected an alternative",
  reject: "rejected an alternative",
  reconsider: "reconsidered an alternative",
  edit: "edited the architecture",
  approve_values: "approved proposed values",
  approve: "approved the architecture for Terraform",
  combine: "combined alternatives",
  restore: "restored an earlier version",
  import: "imported a draw.io diagram",
};

function detailLine(d: Decision): string | null {
  const x = d.details;
  switch (d.kind) {
    case "approve_requirements":
      return `requirements rev ${x.requirementsRevision}`;
    case "generate":
      return `rev ${x.requirementsRevision} → ${(x.versions as number[]).map((v) => `v${v}`).join(", ")}`;
    case "rescore":
      return `order ${(x.order as string[]).join(" › ")}`;
    case "select":
    case "reject":
    case "reconsider":
      return `${String(x.pattern)} · v${d.version}`;
    case "edit":
    case "approve_values":
      return `v${x.parentVersion} → v${d.version} · ${(x.operations as string[]).join(", ")}`;
    case "approve":
      return `v${d.version}`;
    case "combine":
      return `v${x.parentVersion} + ${(x.layers as string[]).join(", ")} from v${x.donorVersion} → v${d.version}`;
    case "restore":
      return `v${x.restoredFrom} → v${d.version}`;
    case "import":
      return `${String(x.fileName)} → v${d.version} · ${x.recognized} resources, ${x.unmapped} unmapped, ${x.warnings} warnings`;
    default:
      return null;
  }
}

export function DecisionLog({
  org,
  project,
  canComment,
}: {
  org: string;
  project: string;
  canComment: boolean;
}) {
  const api = useRef(architectureApi(org, project)).current;
  const [items, setItems] = useState<Decision[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await api.decisions()).decisions);
      setErr(null);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not load decisions.");
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);

  if (err && !items) {
    return (
      <Alert
        tone="danger"
        title="Decision log unavailable"
        action={
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        }
      >
        {err}
      </Alert>
    );
  }
  if (!items) {
    return (
      <div className="text-fg-muted flex items-center gap-2 text-[13px]" aria-busy="true">
        <LoaderCircle size={16} className="animate-spin" aria-hidden /> Loading decisions…
      </div>
    );
  }
  if (!items.length) {
    return (
      <EmptyState
        icon={<MessageSquare />}
        title="No decisions yet"
        description="Approvals, selections, rejections and edits are recorded here with who made them and why."
      />
    );
  }
  return (
    <ol className="border-line space-y-6 border-l pl-5">
      {items.map((d) => (
        <DecisionItem
          key={d.id}
          d={d}
          canComment={canComment}
          onComment={async (body) => {
            await api.comment(d.id, body);
            await load();
          }}
        />
      ))}
    </ol>
  );
}

function DecisionItem({
  d,
  canComment,
  onComment,
}: {
  d: Decision;
  canComment: boolean;
  onComment: (b: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const line = detailLine(d);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await onComment(body.trim());
      setBody("");
      setOpen(false);
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "Could not post the comment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="relative text-[13px]">
      <span className="bg-line-strong absolute top-[7px] -left-[23.5px] size-1.5 rounded-full" aria-hidden />
      <p className="text-fg-2">
        <span className="text-fg font-medium">{d.actorName ?? "Someone"}</span> {KIND[d.kind] ?? d.kind}
        {line ? <Mono className="text-fg-muted ml-2">{line}</Mono> : null}
      </p>
      {d.rationale ? <p className="text-fg border-line mt-1.5 border-l-2 pl-3">{d.rationale}</p> : null}
      <p className="text-fg-muted mt-1 text-xs" title={d.createdAt}>
        {new Date(d.createdAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}
      </p>
      {d.comments.length ? (
        <ul className="mt-2 space-y-1.5">
          {d.comments.map((c) => (
            <li key={c.id} className="bg-surface rounded px-3 py-2">
              <span className="text-fg font-medium">{c.authorName ?? "Someone"}</span>{" "}
              <span className="text-fg-2">{c.body}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {canComment ? (
        open ? (
          <form onSubmit={submit} className="mt-2 flex gap-2">
            <Input
              autoFocus
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Add context for your team"
              aria-label="Comment"
              maxLength={4000}
            />
            <Button type="submit" size="sm" disabled={busy || !body.trim()}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
              Comment
            </Button>
          </form>
        ) : (
          <button
            type="button"
            className="text-fg-muted hover:text-fg-2 mt-1 text-xs"
            onClick={() => setOpen(true)}
          >
            Comment
          </button>
        )
      ) : null}
      {err ? <p className="text-danger mt-1 text-xs">{err}</p> : null}
    </li>
  );
}
