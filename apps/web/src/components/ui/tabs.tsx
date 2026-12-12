"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";

export type TabItem = { id: string; label: string; count?: number; icon?: ReactNode };

/**
 * Accessible tab list (WAI-ARIA tabs, automatic activation): Left/Right/Home/End move and select. The caller renders
 * the panels as `role="tabpanel"` with `id={`${idPrefix}-panel-${id}`}` and `aria-labelledby={`${idPrefix}-tab-${id}`}`.
 * `underline` is the page-level style; `segmented` is a compact switch for choices inside a panel.
 */
export function Tabs({
  tabs,
  value,
  onValueChange,
  idPrefix,
  label,
  variant = "underline",
  panels = true,
  className,
}: {
  tabs: readonly TabItem[];
  value: string;
  onValueChange: (id: string) => void;
  idPrefix: string;
  label: string;
  variant?: "underline" | "segmented";
  /** False when the switch changes fields inside one form instead of showing separate tabpanel elements. */
  panels?: boolean;
  className?: string;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function onKeyDown(e: KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const t = tabs[next]!;
    onValueChange(t.id);
    refs.current[t.id]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        variant === "underline"
          ? "border-line flex gap-1 overflow-x-auto border-b"
          : "border-line bg-sidebar/60 inline-flex gap-0.5 rounded-xl border p-0.5",
        className,
      )}
    >
      {tabs.map((t) => {
        const selected = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            id={`${idPrefix}-tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={selected}
            aria-controls={panels ? `${idPrefix}-panel-${t.id}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => onValueChange(t.id)}
            className={cn(
              "relative inline-flex shrink-0 items-center gap-2 text-[13px] font-medium transition-colors [&_svg]:size-4",
              variant === "underline" ? "h-11 px-3.5" : "h-8 rounded-[10px] px-3",
              selected
                ? variant === "underline"
                  ? "text-fg"
                  : "bg-elevated text-fg shadow-[var(--atlas-seg-shadow)]"
                : "text-fg-muted hover:text-fg-2",
            )}
          >
            {t.icon}
            {t.label}
            {typeof t.count === "number" ? (
              <span
                className={cn(
                  "rounded-full px-1.5 text-[11px] tabular-nums",
                  selected ? "bg-brand/15 text-accent" : "bg-elevated text-fg-muted",
                )}
              >
                {t.count}
              </span>
            ) : null}
            {selected && variant === "underline" ? (
              <span className="bg-brand absolute inset-x-3 -bottom-px h-0.5 rounded-full" aria-hidden />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
