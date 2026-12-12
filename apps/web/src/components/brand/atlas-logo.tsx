import { cn } from "@/lib/cn";

/**
 * Atlas logo — Contour (ADR-0018). The mark is an "A" drawn as three map contour lines rising to a summit;
 * the innermost line carries the azure accent. It is inline SVG on theme tokens, so it follows dark and light
 * themes without separate files. The wordmark is set in Schibsted Grotesk (the product typeface).
 * Static exports (favicon, app icons, OG image, public/brand/*.svg) come from scripts/brand/render-contour-assets.mjs.
 */
export function ContourMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden
      className={cn("shrink-0", className)}
      style={{ display: "block" }}
    >
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="8"
        fill="var(--atlas-surface)"
        stroke="var(--atlas-border-strong)"
      />
      <path
        d="M5 25 L16 6 L27 25"
        fill="none"
        stroke="var(--atlas-text)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M10 25 L16 14.5 L22 25"
        fill="none"
        stroke="var(--atlas-text)"
        strokeOpacity="0.62"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d="M14 25 L16 21.5 L18 25"
        fill="none"
        stroke="var(--atlas-brand)"
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AtlasLogo({
  variant = "lockup",
  height = 32,
  className,
}: {
  variant?: "lockup" | "stacked" | "mark";
  height?: number;
  className?: string;
}) {
  if (variant === "mark")
    return (
      <span className={cn("inline-flex shrink-0", className)} role="img" aria-label="Atlas">
        <ContourMark size={height} />
      </span>
    );

  if (variant === "stacked") {
    const mark = Math.round(height * 0.5);
    return (
      <span
        className={cn("inline-flex shrink-0 flex-col items-center", className)}
        role="img"
        aria-label="Atlas by BeyondStack"
        style={{ gap: Math.round(height * 0.08) }}
      >
        <ContourMark size={mark} />
        <span className="flex flex-col items-center" aria-hidden>
          <span
            className="text-fg font-semibold"
            style={{ fontSize: Math.round(height * 0.26), lineHeight: 1, letterSpacing: "-0.035em" }}
          >
            Atlas
          </span>
          <span
            className="text-fg-muted"
            style={{ fontSize: Math.max(11, Math.round(height * 0.105)), marginTop: 4 }}
          >
            by BeyondStack
          </span>
        </span>
      </span>
    );
  }

  return (
    <span
      className={cn("inline-flex shrink-0 items-center", className)}
      role="img"
      aria-label="Atlas by BeyondStack"
      style={{ gap: Math.round(height * 0.3) }}
    >
      <ContourMark size={height} />
      <span className="flex flex-col justify-center" aria-hidden>
        <span
          className="text-fg font-semibold"
          style={{ fontSize: Math.round(height * 0.6), lineHeight: 1, letterSpacing: "-0.035em" }}
        >
          Atlas
        </span>
        <span
          className="text-fg-muted"
          style={{ fontSize: Math.max(10, Math.round(height * 0.31)), lineHeight: 1.2, marginTop: 1 }}
        >
          by BeyondStack
        </span>
      </span>
    </span>
  );
}
