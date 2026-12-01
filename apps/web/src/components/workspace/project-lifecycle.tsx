"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Section } from "@/components/ui/primitives";
import { lifecycleView, type ApprovalInfo } from "@/lib/lifecycle";
import type { ProjectStageValue } from "@/server/db/schema";
import { call } from "../architecture/api";
import { LifecycleStepper } from "./lifecycle-stepper";

/**
 * Project lifecycle header: the stepper plus a truthful description of where the project stands. It renders
 * from the stored stage first, then refines from the architecture API, which owns approval and staleness.
 */
export function ProjectLifecycle({
  stage,
  progress,
  org,
  project,
  apiEnabled,
  children,
}: {
  stage: ProjectStageValue;
  progress: number;
  org: string;
  project: string;
  apiEnabled: boolean;
  children: React.ReactNode;
}) {
  const [approval, setApproval] = useState<ApprovalInfo>(undefined);
  const initial = lifecycleView(stage, { progress });
  const needsApproval = apiEnabled && initial.approved;

  useEffect(() => {
    if (!needsApproval) return;
    let live = true;
    call<{ approval: ApprovalInfo }>(
      `/api/v1/orgs/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/architecture`,
    )
      .then((r) => live && setApproval(r.approval ?? null))
      .catch(() => undefined); // keep the stage-based view; the Architecture tab shows the error
    return () => {
      live = false;
    };
  }, [needsApproval, org, project]);

  const view = lifecycleView(stage, { progress, approval });
  const base = `/w/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}`;

  return (
    <>
      <LifecycleStepper segments={view.segments} />
      <Section
        title={view.title}
        description={view.description}
        action={
          view.approved ? (
            <Link
              href={`${base}/architecture`}
              className="text-fg shrink-0 text-[13px] whitespace-nowrap underline-offset-4 hover:underline"
            >
              Open the approved architecture
            </Link>
          ) : undefined
        }
      >
        {children}
      </Section>
    </>
  );
}
