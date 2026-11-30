"use client";

import { Button } from "@/components/ui/button";

export default function ErrorBoundary({
  reset,
  error,
}: {
  reset: () => void;
  error: Error & { digest?: string };
}) {
  return (
    <main className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="text-muted-foreground max-w-md text-sm">
        The error was logged. Try again, and if it keeps happening share this reference with support:{" "}
        <span className="font-mono">{error.digest ?? "n/a"}</span>
      </p>
      <Button onClick={reset} variant="secondary">
        Try again
      </Button>
    </main>
  );
}
