"use client";

import { Folders, LayoutDashboard, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { KnowledgeIcon, RulesIcon } from "@/components/brand/atlas-icons";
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
      icon: KnowledgeIcon,
      active: pathname.startsWith(`${base}/knowledge`),
    },
    {
      href: `${base}/rules`,
      label: "Rules",
      icon: RulesIcon,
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

/**
 * Phone: a bottom tab bar (thumb reach, no sideways scrolling). The active tab gets a soft pill behind its icon;
 * the label is always visible so nothing depends on recognising an icon. Respects the home-indicator inset.
 */
export function BottomNav({ orgSlug }: { orgSlug: string }) {
  const items = useItems(orgSlug);
  return (
    <nav
      aria-label="Workspace"
      className="border-line bg-sidebar/95 fixed inset-x-0 bottom-0 z-20 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {items.map(({ href, label, icon: Icon, active }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                active ? "text-fg" : "text-fg-muted",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                  active ? "bg-brand/15 text-accent" : "",
                )}
              >
                <Icon size={19} strokeWidth={active ? 2 : 1.75} aria-hidden />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
