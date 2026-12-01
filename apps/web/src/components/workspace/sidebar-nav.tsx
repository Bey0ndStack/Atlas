"use client";

import { BookOpen, Folders, LayoutDashboard, Settings, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

function useItems(orgSlug: string) {
  const pathname = usePathname();
  const base = `/w/${orgSlug}`;
  // Only implemented areas are listed (PRD §UX: no nonfunctional navigation).
  return [
    { href: base, label: "Overview", icon: LayoutDashboard, active: pathname === base },
    {
      href: `${base}/projects`,
      label: "Projects",
      icon: Folders,
      active: pathname.startsWith(`${base}/projects`),
    },
    {
      href: `${base}/knowledge`,
      label: "Knowledge",
      icon: BookOpen,
      active: pathname.startsWith(`${base}/knowledge`),
    },
    {
      href: `${base}/rules`,
      label: "Rules",
      icon: ShieldCheck,
      active: pathname.startsWith(`${base}/rules`),
    },
    {
      href: `${base}/settings`,
      label: "Settings",
      icon: Settings,
      active: pathname.startsWith(`${base}/settings`),
    },
  ];
}

/** Desktop: 32px items, monochrome icons, active = surface + 2px brand indicator (spec §6). */
export function SidebarNav({ orgSlug }: { orgSlug: string }) {
  const items = useItems(orgSlug);
  return (
    <nav aria-label="Workspace" className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "relative flex h-8 items-center gap-2.5 rounded px-2.5 text-[13px] font-medium transition-colors",
            active ? "bg-surface text-fg" : "text-fg-2 hover:bg-elevated hover:text-fg",
          )}
        >
          {active ? (
            <span className="bg-brand absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full" aria-hidden />
          ) : null}
          <Icon size={16} strokeWidth={1.75} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Mobile: horizontal tabs under the top bar. */
export function MobileNav({ orgSlug }: { orgSlug: string }) {
  const items = useItems(orgSlug);
  return (
    <nav aria-label="Workspace" className="border-line flex gap-1 overflow-x-auto border-b px-2">
      {items.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "-mb-px flex h-10 shrink-0 items-center gap-2 border-b px-2.5 text-[13px] font-medium",
            active ? "border-fg text-fg" : "text-fg-2 border-transparent",
          )}
        >
          <Icon size={16} strokeWidth={1.75} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
