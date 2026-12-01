import type { ReactNode } from "react";

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div>
      <div className="text-center">
        <h1 className="text-xl font-semibold tracking-[-0.02em]">{title}</h1>
        {subtitle ? <p className="text-fg-2 mt-1.5">{subtitle}</p> : null}
      </div>
      <div className="mt-7">{children}</div>
      {footer ? (
        <div className="text-fg-muted border-line mt-7 border-t pt-5 text-center text-[13px]">{footer}</div>
      ) : null}
    </div>
  );
}
