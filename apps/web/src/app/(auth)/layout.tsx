import Link from "next/link";
import type { ReactNode } from "react";
import { AtlasLogo } from "@/components/brand/atlas-logo";
import { ThemeToggle } from "@/components/theme";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex justify-end px-4 py-3">
        <ThemeToggle />
      </header>
      <main id="main-content" className="flex flex-1 items-start justify-center px-4 pt-6 pb-20 sm:pt-14">
        <div className="w-full max-w-[360px]">
          <Link href="/" aria-label="Atlas home" className="mb-10 flex justify-center">
            <AtlasLogo variant="stacked" height={112} />
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
