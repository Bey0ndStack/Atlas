import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LifecycleStepper } from "@/components/workspace/lifecycle-stepper";
import { effectiveStage, LIFECYCLE, lifecycleView, stageLabel } from "./lifecycle";

const UNAVAILABLE = LIFECYCLE.filter((s) => !s.available).map((s) => s.stage);
const stateOf = (v: ReturnType<typeof lifecycleView>, stage: string) =>
  v.segments.find((s) => s.stage === stage)!;

describe("lifecycle availability (M5.1)", () => {
  it("marks exactly the stages this build implements as available", () => {
    expect(LIFECYCLE.filter((s) => s.available).map((s) => s.stage)).toEqual([
      "REQUIREMENTS",
      "ARCHITECTURE",
      "DESIGN",
      "VALIDATION",
    ]);
    expect(UNAVAILABLE).toEqual(["GENERATION", "REVIEW"]);
  });

  it("never describes Terraform checks or results for a stage that is not built", () => {
    for (const s of LIFECYCLE.filter((x) => !x.available)) {
      expect(s.description).toMatch(/validated or planned yet|Not available yet/);
      expect(s.description).not.toMatch(/fmt|TFLint|Checkov|passed|verified/);
    }
    // Architecture validation is explicitly not Terraform validation.
    expect(LIFECYCLE.find((s) => s.stage === "VALIDATION")!.description).toMatch(/not Terraform/);
  });

  it("never shows an unavailable stage as done or current, for any stored stage and approval", () => {
    const approvals = [
      undefined,
      null,
      { version: 3, stale: false, reasons: [] },
      { version: 3, stale: true, reasons: ["x"] },
    ];
    for (const stage of LIFECYCLE.map((s) => s.stage))
      for (const approval of approvals) {
        const v = lifecycleView(stage, { approval, progress: 40 });
        for (const u of UNAVAILABLE) {
          expect(stateOf(v, u).state).toBe("unavailable");
          expect(stateOf(v, u).status).toBe(
            LIFECYCLE.find((s) => s.stage === u)!.unavailableStatus ?? "not available",
          );
        }
        expect(v.segments.filter((s) => s.state === "active").length).toBeLessThanOrEqual(1);
      }
  });

  it("follows the real stage before approval", () => {
    const req = lifecycleView("REQUIREMENTS", { progress: 62.4 });
    expect(stateOf(req, "REQUIREMENTS")).toMatchObject({
      state: "active",
      status: "current – 62%",
      progress: 62,
    });
    expect(stateOf(req, "ARCHITECTURE").state).toBe("planned");
    expect(req.title).toBe("Current stage – Requirements");

    const design = lifecycleView("DESIGN");
    expect(design.segments.map((s) => s.state)).toEqual([
      "done",
      "done",
      "active",
      "planned",
      "unavailable",
      "unavailable",
    ]);
    expect(stateOf(design, "DESIGN").status).toBe("current");
    expect(design.approved).toBe(false);
  });
});

describe("after architecture approval", () => {
  it("is a terminal 'Architecture approved' state that says generated Terraform is not validated", () => {
    const v = lifecycleView("VALIDATION", { approval: { version: 5, stale: false, reasons: [] } });
    expect(v.approved).toBe(true);
    expect(v.title).toBe("Architecture approved");
    expect(v.description).toMatch(/^Version v5 passed Atlas's deterministic architecture rules/);
    expect(v.description).toMatch(/generated code has not been validated or planned yet/);
    expect(v.segments.map((s) => s.state)).toEqual([
      "done",
      "done",
      "done",
      "done",
      "unavailable",
      "unavailable",
    ]);
    expect(stateOf(v, "VALIDATION").status).toBe("approved");
    expect(v.segments.some((s) => s.state === "active")).toBe(false);
  });

  it("reads projects approved before M5.1 (stored as GENERATION) as approved architectures, not Terraform", () => {
    expect(effectiveStage("GENERATION")).toBe("VALIDATION");
    expect(effectiveStage("REVIEW")).toBe("VALIDATION");
    const legacy = lifecycleView("GENERATION");
    expect(legacy.title).toBe("Architecture approved");
    expect(legacy.description).toMatch(/^The approved version passed/);
    expect(stateOf(legacy, "GENERATION").state).toBe("unavailable");
    expect(stageLabel("GENERATION")).toBe("Architecture approved");
    expect(stageLabel("DESIGN")).toBe("Visual design");
  });

  it("flags an approval that no longer matches the project, without claiming more", () => {
    const v = lifecycleView("VALIDATION", {
      approval: {
        version: 3,
        stale: true,
        reasons: ["v4 has changes that are not approved; the approval still applies to v3."],
      },
    });
    expect(v.title).toBe("Architecture approved – review needed");
    expect(v.description).toMatch(/v4 has changes that are not approved/);
    expect(stateOf(v, "VALIDATION")).toMatchObject({ state: "active", status: "approved – review needed" });
  });

  it("does not claim approval when the API reports no approved version", () => {
    const v = lifecycleView("VALIDATION", { approval: null });
    expect(v.approved).toBe(false);
    expect(v.title).toBe("Current stage – Architecture validation");
    expect(stateOf(v, "VALIDATION").state).toBe("active");
  });
});

describe("LifecycleStepper markup", () => {
  const html = (stage: Parameters<typeof lifecycleView>[0]) =>
    renderToStaticMarkup(createElement(LifecycleStepper, { segments: lifecycleView(stage).segments }));

  it("renders unavailable Terraform stages as not available, never current or done", () => {
    const out = html("GENERATION");
    expect(out).toMatch(/data-state="unavailable"[^]*?Terraform[^]*?generator only/);
    expect(out).not.toMatch(/>M[0-9]</); // internal milestone tags are not shown to users
    expect(out.match(/data-state="unavailable"/g)).toHaveLength(2);
    expect(out).not.toMatch(/>[^<]*current[^<]*</); // no visible "current" text (icons use currentColor)
    expect(out).not.toMatch(/aria-current/);
    expect(out).toContain("approved");
  });

  it("marks only the real current stage with aria-current", () => {
    const out = html("DESIGN");
    expect(out.match(/aria-current="step"/g)).toHaveLength(1);
    expect(out).toMatch(/aria-current="step"[^]*?Visual design/);
  });
});
