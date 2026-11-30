/* eslint-disable @next/next/no-img-element -- static brand SVGs; next/image adds nothing for vector logos */
import { cn } from "@/lib/cn";

/**
 * Official Atlas logo (Atlas Pipeline logo kit, public/brand/kit — see docs/brand/LOGO_KIT_USAGE.html).
 * The UI uses "-tight" copies whose viewBox hugs the artwork (scripts/brand/tighten_logo_kit.mjs); the
 * artwork itself is unmodified. The color-dark variant is shown on the dark theme and color-light on
 * the light theme. The logo is the only multi-color, gradient element in the product (DESIGN_SYSTEM.md).
 */
const VARIANTS = {
  lockup: { file: "atlas-logo", ratio: 353.6 / 108.6 },
  stacked: { file: "atlas-logo-stacked", ratio: 369.0 / 459.2 },
  mark: { file: "atlas-mark", ratio: 114.6 / 94.2 },
} as const;

export function AtlasLogo({
  variant = "lockup",
  height = 32,
  className,
}: {
  variant?: keyof typeof VARIANTS;
  height?: number;
  className?: string;
}) {
  const { file, ratio } = VARIANTS[variant];
  const width = Math.round(height * ratio);
  const label = variant === "mark" ? "Atlas" : "Atlas by BeyondStack";
  return (
    <span className={cn("inline-flex shrink-0", className)}>
      <img
        src={`/brand/${file}-color-dark-tight.svg`}
        alt={label}
        width={width}
        height={height}
        className="hidden dark:block"
        draggable={false}
      />
      <img
        src={`/brand/${file}-color-light-tight.svg`}
        alt={label}
        width={width}
        height={height}
        className="block dark:hidden"
        draggable={false}
      />
    </span>
  );
}
