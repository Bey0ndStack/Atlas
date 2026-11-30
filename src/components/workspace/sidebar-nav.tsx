"use client";

import { FolderKanban, LayoutDashboard, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** Only implemented areas are listed (docs/PRD.md §UX: no nonfunctional navigation). */
export function SidebarNav({ orgSlug }: { orgSlug: string }) {
  const pathname = usePathname();
  const base = `/w/${orgSlug}`;
  const items = [
    { href: base, label: "Overview", icon: LayoutDashboard, active: pathname === base },
    {
      href: `${base}/projects`,
      label: "Projects",
      icon: FolderKanban,
      active: pathname.startsWith(`${base}/projects`),
    },
    {
      href: `${base}/settings`,
      label: "Settings",
      icon: Settings,
      active: pathname.startsWith(`${base}/settings`),
    },
  ];
  return (
    <nav aria-label="Workspace" className="flex gap-1 md:flex-col">
      {items.map(({ href, label, icon: Icon, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold transition-colors",
            active
              ? "bg-muted text-foreground"
              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
        >
          <Icon className={cn("size-4", active && "text-signal")} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
