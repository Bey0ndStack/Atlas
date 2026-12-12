import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/**
 * Buttons (ADR-0023). One primary (accent) button per view; a disabled primary turns neutral, never a dimmed accent.
 * The look lives in `.atlas-btn-*` (globals.css): a lit top edge, a small lift on hover and a press. Icons are 16px,
 * monochrome, currentColor. Put `className="atlas-btn-nudge"` on a trailing arrow to make it lean forward on hover.
 */
export const buttonVariants = cva(
  "atlas-btn inline-flex items-center justify-center gap-1.5 rounded-[10px] border text-[13px] font-medium whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "atlas-btn-primary disabled:opacity-100",
        secondary: "atlas-btn-secondary",
        ghost: "atlas-btn-ghost",
        danger: "atlas-btn-danger",
      },
      size: {
        sm: "h-7 px-2.5 text-xs",
        md: "h-9 px-3.5 sm:h-8",
        lg: "h-11 px-5 text-sm",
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
