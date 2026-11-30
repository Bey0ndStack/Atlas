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
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {subtitle ? <p className="text-muted-foreground mt-1.5 text-sm">{subtitle}</p> : null}
      <div className="mt-6">{children}</div>
      {footer ? <div className="text-muted-foreground mt-6 text-center text-sm">{footer}</div> : null}
    </div>
  );
}
