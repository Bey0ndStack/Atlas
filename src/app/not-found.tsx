import { AtlasLogo } from "@/components/brand";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <AtlasLogo />
      <div>
        <p className="text-signal font-mono text-sm">404</p>
        <h1 className="mt-2 text-2xl font-bold">We couldn’t find that</h1>
        <p className="text-muted-foreground mt-2 max-w-md text-sm">
          It may not exist, or you may not have access to it.
        </p>
      </div>
      <ButtonLink href="/app" variant="secondary">
        Go to your workspace
      </ButtonLink>
    </main>
  );
}
