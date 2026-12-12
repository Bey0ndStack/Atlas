import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { AtlasLogo } from "@/components/brand/atlas-logo";
import { ThemeToggle } from "@/components/theme";
import { TierBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { BottomNav, SidebarNav } from "@/components/workspace/sidebar-nav";
import { VerifyEmailBanner } from "@/components/workspace/verify-banner";
import { getPlan } from "@/server/billing/plans";
import { actorFrom, requireUser } from "@/server/auth/current";
import { env } from "@/server/env";
import { orNotFound } from "@/server/pages";
import { requireAccess } from "@/server/tenancy/access";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ org: string }>;
}) {
  const { org } = await params;
  const user = await requireUser();
  const ctx = await orNotFound(requireAccess(actorFrom(user), org, "org:read"));
  const plan = getPlan(ctx.planKey);
  const home = `/w/${ctx.organizationSlug}`;
  const signOut = (
    <form action={logoutAction}>
      <Button variant="ghost" size="icon" aria-label="Sign out" type="submit">
        <LogOut aria-hidden />
      </Button>
    </form>
  );

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {/* Desktop sidebar */}
      <aside
        aria-label="Workspace navigation"
        className="bg-sidebar border-line hidden w-60 shrink-0 flex-col border-r md:sticky md:top-0 md:flex md:h-dvh"
      >
        <div className="px-4 pt-4 pb-3">
          <Link href={home} aria-label="Atlas home" className="inline-flex">
            <AtlasLogo height={40} />
          </Link>
        </div>
        <div className="border-line mx-3 border-y px-1 py-2.5">
          <p className="truncate text-[13px] font-medium" title={ctx.organizationName}>
            {ctx.organizationName}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-fg-muted font-mono text-[11px]">
              {ctx.organizationKind === "PERSONAL" ? "personal" : "team"}
            </span>
            <TierBadge planKey={plan.key} name={plan.name} />
          </div>
        </div>
        <div className="px-3 py-3">
          <SidebarNav orgSlug={ctx.organizationSlug} />
        </div>
        <div className="border-line mt-auto flex items-center justify-between gap-2 border-t px-3 py-3">
          <div className="min-w-0 pl-1">
            <p className="truncate text-[13px] font-medium">{user.name}</p>
            <p className="text-fg-muted truncate text-xs">{user.email}</p>
          </div>
          <div className="flex">
            <ThemeToggle />
            {signOut}
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="bg-sidebar sticky top-0 z-10 md:hidden">
        <div className="border-line flex h-14 items-center justify-between border-b px-4">
          <Link href={home} aria-label="Atlas home" className="inline-flex">
            <AtlasLogo height={28} />
          </Link>
          <div className="flex items-center gap-1">
            <TierBadge planKey={plan.key} name={plan.name} />
            <ThemeToggle />
            {signOut}
          </div>
        </div>
      </header>

      <main id="main-content" className="min-w-0 flex-1 pb-20 md:pb-0">
        <div className="mx-auto max-w-[1200px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
          {!user.emailVerifiedAt ? (
            <VerifyEmailBanner email={user.email} devMailbox={env().MAIL_TRANSPORT === "outbox"} />
          ) : null}
          {children}
        </div>
      </main>

      <BottomNav orgSlug={ctx.organizationSlug} />
    </div>
  );
}
