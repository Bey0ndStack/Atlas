"use client";

import { OctagonAlert } from "lucide-react";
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
      <OctagonAlert size={28} strokeWidth={1.5} className="text-danger" aria-hidden />
      <h1 className="text-xl font-semibold tracking-[-0.02em]">Something went wrong</h1>
      <p className="text-fg-2 max-w-md">
        The error was logged. Try again; if it keeps happening, share this reference with support:{" "}
        <span className="text-fg font-mono text-xs">{error.digest ?? "n/a"}</span>
      </p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
