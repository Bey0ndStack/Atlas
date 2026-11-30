import type { ReactNode } from "react";

/** Spec §6 page header: back link, title + badges on one row, description, hairline divider. */
export function PageHeader({
  title,
  badges,
  description,
  actions,
  back,
}: {
  title: ReactNode;
  badges?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="border-line border-b pb-5">
      {back ? <div className="text-fg-muted mb-3 text-[13px]">{back}</div> : null}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em]">{title}</h1>
            {badges ? <div className="flex flex-wrap items-center gap-1.5">{badges}</div> : null}
          </div>
          {description ? <p className="text-fg-2 mt-1.5 max-w-2xl">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
