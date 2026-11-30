import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { AtlasLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { SidebarNav } from "@/components/workspace/sidebar-nav";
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

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <aside className="border-border bg-surface flex shrink-0 flex-col gap-4 border-b px-3 py-4 md:sticky md:top-0 md:h-dvh md:w-60 md:border-r md:border-b-0">
        <Link href={`/w/${ctx.organizationSlug}`} className="px-2">
          <AtlasLogo />
        </Link>
        <div className="border-border rounded-md border px-3 py-2">
          <p className="truncate text-sm font-semibold">{ctx.organizationName}</p>
          <div className="text-muted-foreground mt-1 flex flex-wrap items-center justify-between gap-1.5 text-xs">
            <span>{ctx.organizationKind === "PERSONAL" ? "Personal workspace" : "Team workspace"}</span>
            <Badge tone="signal">{plan.name} plan</Badge>
          </div>
        </div>
        <SidebarNav orgSlug={ctx.organizationSlug} />
        <div className="border-border mt-auto hidden items-center justify-between gap-2 border-t px-1 pt-3 md:flex">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="text-muted-foreground truncate text-xs">{user.email}</p>
          </div>
          <div className="flex">
            <ThemeToggle />
            <form action={logoutAction}>
              <Button variant="ghost" size="icon" aria-label="Sign out" type="submit">
                <LogOut />
              </Button>
            </form>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
          {!user.emailVerifiedAt ? (
            <VerifyEmailBanner email={user.email} devMailbox={env().MAIL_TRANSPORT === "outbox"} />
          ) : null}
          {children}
        </div>
      </div>
    </div>
  );
}
