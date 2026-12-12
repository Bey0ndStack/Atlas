import {
  Ban,
  BadgeCheck,
  ClipboardCheck,
  FileUp,
  FolderPlus,
  GitMerge,
  History,
  ListChecks,
  PencilLine,
  RotateCcw,
  ScanSearch,
  Undo2,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { AlternativesIcon, SparkIcon } from "@/components/brand/atlas-icons";
import { cn } from "@/lib/cn";
import { describeActivity, timeAgo } from "@/lib/format";

export type ActivityItem = {
  id: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
  actorName: string | null;
};

type Glyph = LucideIcon | typeof SparkIcon;

/** One icon per kind of event, so a long history can be scanned by shape. */
const ICONS: Record<string, Glyph> = {
  "user.registered": UserRound,
  "project.created": FolderPlus,
  "project.updated": PencilLine,
  "project.archived": Ban,
  "project.restored": Undo2,
  "requirements.extracted": SparkIcon,
  "requirements.set": ListChecks,
  "requirements.approve": ListChecks,
  "requirements.reject": Ban,
  "requirements.clear": RotateCcw,
  "architecture.approve_requirements": ClipboardCheck,
  "architecture.generate": AlternativesIcon,
  "architecture.rescore": ScanSearch,
  "architecture.select": ScanSearch,
  "architecture.reject": Ban,
  "architecture.reconsider": RotateCcw,
  "architecture.edit": PencilLine,
  "architecture.approve_values": BadgeCheck,
  "architecture.approve": BadgeCheck,
  "architecture.combine": GitMerge,
  "architecture.restore": Undo2,
  "architecture.import": FileUp,
};

function glyphFor(action: string): Glyph {
  return ICONS[action] ?? History;
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** "Today", "Yesterday", or "Mon, 8 Dec". */
export function dayLabel(d: Date, now = new Date()) {
  if (dayKey(d) === dayKey(now)) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(y)) return "Yesterday";
  return d.toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
}

export function groupByDay<T extends { createdAt: Date }>(items: T[], now = new Date()) {
  const groups: { label: string; items: T[] }[] = [];
  for (const it of items) {
    const label = dayLabel(it.createdAt, now);
    const last = groups.at(-1);
    if (last && last.label === label) last.items.push(it);
    else groups.push({ label, items: [it] });
  }
  return groups;
}

function Row({ a, last }: { a: ActivityItem; last: boolean }) {
  const Icon = glyphFor(a.action);
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {/* the line that ties the events together; it stops at the last one */}
      {!last ? <span className="bg-line absolute top-8 bottom-0 left-4 w-px" aria-hidden /> : null}
      <span
        className="border-line bg-elevated text-fg-2 relative grid size-8 shrink-0 place-items-center rounded-lg border"
        aria-hidden
      >
        <Icon size={15} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-fg-2 text-[13px] leading-snug">
          <span className="text-fg font-medium">{a.actorName ?? "Someone"}</span> {describeActivity(a.action)}
          {Array.isArray(a.metadata.fields) ? (
            <span className="text-fg-muted font-mono text-xs">
              {" "}
              ({(a.metadata.fields as string[]).join(", ")})
            </span>
          ) : null}
        </p>
        <p className="text-fg-muted mt-0.5 text-xs" title={a.createdAt.toISOString()}>
          {timeAgo(a.createdAt)}
        </p>
      </div>
    </li>
  );
}

/**
 * Project history as a timeline. `compact` shows the newest few in one list for the overview, with a link to the
 * full Activity page; the full view groups events by day.
 */
export function ActivityFeed({
  items,
  compact = false,
  allHref,
  className,
}: {
  items: ActivityItem[];
  compact?: boolean;
  allHref?: string;
  className?: string;
}) {
  if (!items.length)
    return <p className="text-fg-muted text-[13px]">Nothing has happened in this project yet.</p>;
  if (compact) {
    const shown = items.slice(0, 5);
    return (
      <div className={className}>
        <ol aria-label="Recent activity">
          {shown.map((a, i) => (
            <Row key={a.id} a={a} last={i === shown.length - 1} />
          ))}
        </ol>
        {allHref && items.length > shown.length ? (
          <Link
            href={allHref}
            className="text-accent mt-4 inline-block text-[13px] font-medium underline-offset-4 hover:underline"
          >
            View all activity →
          </Link>
        ) : null}
      </div>
    );
  }
  return (
    <div className={cn("space-y-8", className)}>
      {groupByDay(items).map((g) => (
        <section key={g.label} aria-label={g.label}>
          <h3 className="text-fg-muted mb-4 text-[11px] font-semibold tracking-[0.08em] uppercase">
            {g.label}
          </h3>
          <ol>
            {g.items.map((a, i) => (
              <Row key={a.id} a={a} last={i === g.items.length - 1} />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
