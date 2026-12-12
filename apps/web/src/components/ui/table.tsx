import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/**
 * Spec §6 tables: surface header, 12/500 muted labels, 44px rows, hairline dividers, elevated hover.
 * The wrapper is `relative` on purpose: an `sr-only` cell label is absolutely positioned, and without a
 * positioned ancestor inside the scroll box it escapes the clipping and widens the whole page on phones.
 */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="border-line relative overflow-x-auto rounded-lg border">
      <table className={cn("w-full border-collapse text-left text-sm", className)} {...props} />
    </div>
  );
}

export function THead(props: ComponentProps<"thead">) {
  return <thead className="bg-surface" {...props} />;
}

export function TH({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn(
        "text-fg-muted border-line h-9 border-b px-4 text-xs font-medium whitespace-nowrap",
        className,
      )}
      {...props}
    />
  );
}

export function TR({ className, ...props }: ComponentProps<"tr">) {
  return (
    <tr
      className={cn("border-line hover:bg-elevated border-b transition-colors last:border-b-0", className)}
      {...props}
    />
  );
}

export function TD({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("h-11 px-4 align-middle", className)} {...props} />;
}
