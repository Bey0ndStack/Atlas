import { useId } from "react";
import { cn } from "@/lib/cn";
import { LOGO } from "./logo-geometry";

const SHIFT = LOGO.holo.period / Math.cos((25 * Math.PI) / 180); // one gradient period along x

/**
 * Atlas logo (design spec §0). Outlined SVG — no font dependency. The holographic gradient on the
 * "A" is the only gradient in the product; it shimmers once on load and loops on hover only, and is
 * static under prefers-reduced-motion. Colors come from --atlas-logo-* / --atlas-holo-* tokens so the
 * same markup serves dark and light themes.
 */
export function AtlasLogo({
  size = 28,
  wordmark = true,
  className,
  animate = true,
}: {
  size?: number;
  wordmark?: boolean;
  className?: string;
  animate?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const [vx, vy, vw, vh] = wordmark ? LOGO.lockupViewBox : [0, 0, LOGO.size, LOGO.size];
  const scale = size / LOGO.size;
  const small = size < 20;
  return (
    <span className={cn("atlas-logo inline-flex shrink-0", className)}>
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        width={vw * scale}
        height={vh * scale}
        role="img"
        aria-label="Atlas by BeyondStack"
        style={{ overflow: "visible" }}
      >
        <defs>
          <linearGradient
            id={`${id}-g`}
            gradientUnits="userSpaceOnUse"
            x1={LOGO.holo.x1}
            y1={0}
            x2={LOGO.holo.x1 + LOGO.holo.period}
            y2={0}
            spreadMethod="repeat"
            gradientTransform={`rotate(25 ${LOGO.size / 2} ${LOGO.size / 2})`}
          >
            {["--atlas-holo-1", "--atlas-holo-2", "--atlas-holo-3", "--atlas-holo-4", "--atlas-holo-1"].map(
              (v, i) => (
                <stop key={i} offset={i / 4} style={{ stopColor: `var(${v})` }} />
              ),
            )}
          </linearGradient>
          <clipPath id={`${id}-c`}>
            <path d={LOGO.markPath} />
          </clipPath>
        </defs>
        <rect
          x={0.5}
          y={0.5}
          width={LOGO.size - 1}
          height={LOGO.size - 1}
          rx={LOGO.radius - 0.5}
          style={{ fill: "var(--atlas-logo-box)", stroke: small ? "none" : "var(--atlas-logo-border)" }}
          strokeWidth={1}
        />
        <g clipPath={`url(#${id}-c)`}>
          <rect
            className={animate && !small ? "atlas-holo-band" : undefined}
            x={0}
            y={0}
            width={LOGO.size + SHIFT}
            height={LOGO.size}
            fill={`url(#${id}-g)`}
            style={{ ["--atlas-holo-shift" as string]: SHIFT }}
          />
        </g>
        {wordmark ? (
          <>
            <path d={LOGO.wordmarkPath} style={{ fill: "var(--atlas-text)" }} />
            <path d={LOGO.byPath} style={{ fill: "var(--atlas-text-muted)" }} />
            <path d={LOGO.beyondStackPath} style={{ fill: "var(--atlas-text-2)" }} />
          </>
        ) : null}
      </svg>
    </span>
  );
}
