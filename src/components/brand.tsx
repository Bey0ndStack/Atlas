import { cn } from "@/lib/cn";

/**
 * BeyondStack symbol, built from the brand kit geometry (64-unit grid). Stem and bowls follow the
 * text color; the signal line and node are always the signal color.
 */
export function BeyondStackSymbol({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-7", className)} aria-hidden>
      <rect x="4" y="4" width="8" height="56" rx="3" fill="currentColor" />
      <path d="M8 7.5H32A8.5 8.5 0 0 1 32 24.5H8" fill="none" stroke="currentColor" strokeWidth="7" />
      <path d="M8 36.5H34A10 10 0 0 1 34 56.5H8" fill="none" stroke="currentColor" strokeWidth="7" />
      <path d="M12 30.5H55" fill="none" stroke="var(--signal)" strokeWidth="2.2" />
      <circle cx="55" cy="30.5" r="4.5" fill="var(--signal)" />
    </svg>
  );
}

export function AtlasLogo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <BeyondStackSymbol />
      {compact ? null : (
        <span className="leading-none">
          <span className="block text-[17px] font-bold tracking-tight">Atlas</span>
          <span className="text-muted-foreground block text-[11px]">
            by Beyond<span className="font-bold">Stack</span>
          </span>
        </span>
      )}
    </span>
  );
}
