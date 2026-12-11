import logos from "./tech-logos.json";
import { cn } from "@/lib/cn";

export type TechLogoName = keyof typeof logos;

/**
 * Official technology marks (Simple Icons paths; see public/icons/NOTICE.md). GitHub's mark is drawn in the
 * current text color, as GitHub's guidelines require on dark backgrounds; others use their brand color.
 */
export function TechLogo({
  name,
  size = 16,
  className,
  title,
}: {
  name: TechLogoName;
  size?: number;
  className?: string;
  title?: string;
}) {
  const l = logos[name];
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      className={cn("shrink-0", className)}
      fill={name === "github" ? "currentColor" : `#${l.hex}`}
    >
      {title ? <title>{title}</title> : null}
      <path d={l.path} />
    </svg>
  );
}

/** The official AWS cloud logo (Architecture Icons group asset), light or dark variant by theme. */
export function AwsLogo({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- official SVG asset */}
      <img
        src="/icons/aws/AWSCloudlogoDark.svg"
        width={size}
        height={size}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        className={cn("dark-only shrink-0", className)}
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- official SVG asset */}
      <img
        src="/icons/aws/AWSCloudlogo.svg"
        width={size}
        height={size}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        className={cn("light-only shrink-0", className)}
      />
    </>
  );
}
