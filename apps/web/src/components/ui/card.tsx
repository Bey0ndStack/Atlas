import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A titled card for side information (properties, recent activity). Replaces long, borderless columns. */
export function Card({
  title,
  action,
  children,
  className,
  ...props
}: Omit<ComponentProps<"section">, "title"> & { title: ReactNode; action?: ReactNode }) {
  return (
    <section
      className={cn("border-line bg-surface/40 shadow-card min-w-0 rounded-xl border", className)}
      {...props}
    >
      <header className="border-line flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 className="text-[13px] font-semibold">{title}</h2>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}
