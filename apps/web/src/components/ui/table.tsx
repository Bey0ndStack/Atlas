import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/**
 * Tables (ADR-0023): a rounded card with a quiet small-caps header, roomy 56px rows, hairline dividers and a soft
 * accent edge on the hovered row. The wrapper is `relative` on purpose: an `sr-only` cell label is absolutely
 * positioned, and without a positioned ancestor inside the scroll box it escapes the clipping and widens the whole
 * page on phones.
 */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="border-line bg-surface/40 shadow-card relative overflow-x-auto rounded-xl border">
      <table
        className={cn("w-full border-separate border-spacing-0 text-left text-sm", className)}
        {...props}
      />
    </div>
  );
}

export function THead(props: ComponentProps<"thead">) {
  return <thead className="bg-sidebar/60" {...props} />;
}

export function TH({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "text-fg-muted border-line h-10 border-b px-4 text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap uppercase",
        className,
      )}
      {...props}
    />
  );
}

export function TR({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn(
        "hover:bg-hover/50 transition-colors",
        "[&>td]:border-line [&:last-child>td]:border-b-0 [&>td]:border-b",
        "[&>td:first-child]:transition-shadow hover:[&>td:first-child]:shadow-[inset_2px_0_0_var(--atlas-brand)]",
        className,
      )}
      {...props}
    />
  );
}

export function TD({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("h-14 px-4 align-middle", className)} {...props} />;
}
