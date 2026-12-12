import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** Spec §3. One primary (accent) button per view; disabled primaries turn neutral, never a dimmed accent. Icons are 16px, monochrome, currentColor. */
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded border text-[13px] font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "border-btn-border bg-btn text-btn-fg hover:bg-btn-hover disabled:border-line disabled:bg-elevated disabled:text-fg-muted disabled:opacity-100",
        secondary: "border-line bg-surface text-fg hover:border-line-strong hover:bg-elevated",
        ghost: "border-transparent text-fg-2 hover:bg-elevated hover:text-fg",
        danger: "border-line text-danger hover:bg-danger-bg",
      },
      size: {
        sm: "h-7 px-2.5 text-xs",
        md: "h-9 px-3 sm:h-8",
        icon: "size-9 sm:size-8",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type Variants = VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ComponentProps<"button"> & Variants) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export function ButtonLink({ className, variant, size, ...props }: ComponentProps<typeof Link> & Variants) {
  return <Link className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
