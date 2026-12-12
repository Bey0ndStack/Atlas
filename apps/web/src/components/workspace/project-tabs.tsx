"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** Project sub-navigation. The active tab uses the 2px brand indicator (the one allowed accent detail). */
export function ProjectTabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav
      aria-label="Project"
      className="border-line -mt-px mb-8 flex gap-1 overflow-x-auto border-b [mask-image:linear-gradient(to_right,#000_calc(100%-32px),transparent)] md:[mask-image:none]"
    >
      {tabs.map((t, i) => {
        const active = i === 0 ? path === t.href : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-10 shrink-0 items-center px-3 text-[13px] font-medium transition-colors",
              active ? "text-fg" : "text-fg-muted hover:text-fg-2",
            )}
          >
            {t.label}
            {active ? <span className="bg-brand absolute inset-x-3 -bottom-px h-0.5" aria-hidden /> : null}
          </Link>
        );
      })}
    </nav>
  );
}
