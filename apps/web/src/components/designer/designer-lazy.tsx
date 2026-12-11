"use client";

import dynamic from "next/dynamic";
import { LoaderCircle } from "lucide-react";

/**
 * The designer (React Flow, the domain catalog, the draw.io importer) is the heaviest client code in Atlas
 * and cannot render on the server, so it loads on demand. The placeholder reserves the canvas height so the
 * page does not shift when the designer arrives.
 */
const Designer = dynamic(() => import("./designer").then((m) => m.Designer), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      className="border-line text-fg-muted flex h-[62vh] min-h-[420px] items-center justify-center gap-2 rounded-lg border text-[13px] lg:h-[72vh]"
    >
      <LoaderCircle size={16} className="animate-spin" aria-hidden />
      Loading the designer…
    </div>
  ),
});

export function DesignerLazy(props: { org: string; project: string; canEdit: boolean }) {
  return <Designer {...props} />;
}
