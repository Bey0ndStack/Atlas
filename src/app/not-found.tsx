import { AtlasLogo } from "@/components/brand/atlas-logo";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 px-6 text-center">
      <AtlasLogo size={36} wordmark={false} />
      <div>
        <p className="text-fg-muted font-mono text-xs">404</p>
        <h1 className="mt-2 text-xl font-semibold tracking-[-0.02em]">We couldn’t find that</h1>
        <p className="text-fg-2 mt-1.5 max-w-sm">It may not exist, or you may not have access to it.</p>
      </div>
      <ButtonLink href="/app">Go to your workspace</ButtonLink>
    </main>
  );
}
