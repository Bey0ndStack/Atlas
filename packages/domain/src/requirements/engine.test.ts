import { describe, expect, it } from "vitest";
import { findMissingRequirements, requirementsIrSchema } from "../ir/requirements-ir";
import {
  analystOutputSchema,
  applyAnalystUpdates,
  applyUserDecision,
  buildOpenQuestions,
  DecisionError,
  emptyRequirements,
  getTracked,
  requirementsProgress,
} from "./engine";
import { REQUIREMENT_FIELDS } from "./fields";

const PROMPT =
  "I want to build an e-commerce application on AWS. It should support approximately 50,000 users, be highly available, have reasonable costs, and use containers.";
const msgs = [{ id: "m1", content: PROMPT }];
const state = (ir: ReturnType<typeof emptyRequirements>, p: string) => getTracked(ir, p)?.provenance.state;

describe("emptyRequirements", () => {
  it("is schema-valid with every field explicitly unknown", () => {
    const ir = emptyRequirements("p1");
    expect(requirementsIrSchema.safeParse(ir).success).toBe(true);
    for (const f of REQUIREMENT_FIELDS) {
      expect(state(ir, f.path)).toBe("unknown");
      expect(getTracked(ir, f.path)?.value).toBeUndefined();
    }
    expect(findMissingRequirements(ir)).toHaveLength(8);
  });
});

describe("applyAnalystUpdates (AI-06)", () => {
  const prdUpdates = analystOutputSchema.parse({
    reply: "Got it.",
    updates: [
      {
        path: "workload.type",
        value: "web_application",
        basis: "user_stated",
        quote: "an e-commerce application",
      },
      { path: "cloud.provider", value: "aws", basis: "user_stated", quote: "on AWS" },
      {
        path: "traffic.expectedUsers",
        value: 50000,
        basis: "user_stated",
        quote: "approximately 50,000 users",
      },
      { path: "availability.target", value: "high", basis: "user_stated", quote: "be highly available" },
      { path: "budget.priority", value: "balanced", basis: "user_stated", quote: "reasonable costs" },
      { path: "preferences.compute", value: "containers", basis: "user_stated", quote: "use containers" },
      {
        path: "data.stores",
        value: ["relational"],
        basis: "inferred",
        rationale: "Orders and inventory are relational.",
      },
    ],
    questions: [{ path: "cloud.regions", question: "Which AWS region should host the store?" }],
  });

  it("marks quoted user facts specified, guesses inferred, and leaves the rest unknown", () => {
    const { ir, applied, skipped } = applyAnalystUpdates(
      emptyRequirements("p1"),
      prdUpdates.updates,
      msgs,
      1,
    );
    expect(skipped).toEqual([]);
    expect(applied).toHaveLength(7);
    expect(state(ir, "traffic.expectedUsers")).toBe("specified");
    expect(getTracked(ir, "traffic.expectedUsers")?.provenance.source).toEqual({ kind: "user", ref: "m1" });
    expect(state(ir, "data.stores")).toBe("inferred");
    expect(state(ir, "cloud.regions")).toBe("unknown");
    expect(state(ir, "data.classification")).toBe("unknown");
    expect(findMissingRequirements(ir).map((m) => m.path)).toEqual([
      "cloud.regions",
      "data.classification",
      "security.publicExposure",
    ]);
    expect(ir.revision).toBe(1);
  });

  it("downgrades a fabricated quote to inferred (with rationale) or skips it (without)", () => {
    const ir0 = emptyRequirements("p1");
    const r1 = applyAnalystUpdates(
      ir0,
      [
        {
          path: "data.classification",
          value: "regulated",
          basis: "user_stated",
          quote: "we handle medical records",
        },
      ],
      msgs,
      1,
    );
    expect(r1.skipped).toEqual([{ path: "data.classification", reason: "unverified_quote" }]);
    const r2 = applyAnalystUpdates(
      ir0,
      [
        {
          path: "data.classification",
          value: "confidential",
          basis: "user_stated",
          quote: "card numbers",
          rationale: "E-commerce handles payment data.",
        },
      ],
      msgs,
      1,
    );
    expect(state(r2.ir, "data.classification")).toBe("inferred");
  });

  it("requires a rationale for inferences", () => {
    const r = applyAnalystUpdates(
      emptyRequirements("p1"),
      [{ path: "traffic.pattern", value: "daily_peaks", basis: "inferred" }],
      msgs,
      1,
    );
    expect(r.skipped).toEqual([{ path: "traffic.pattern", reason: "missing_rationale" }]);
  });

  it("never overwrites the user's decisions (IR-03)", () => {
    let ir = applyUserDecision(
      emptyRequirements("p1"),
      { action: "set", path: "preferences.compute", value: "serverless" },
      "u1",
      new Date(),
      1,
    );
    ir = applyUserDecision(
      ir,
      { action: "set", path: "cloud.regions", value: ["eu-west-1"] },
      "u1",
      new Date(),
      2,
    );
    ir = applyUserDecision(ir, { action: "reject", path: "cloud.regions" }, "u1", new Date(), 3);
    const r = applyAnalystUpdates(
      ir,
      [
        { path: "preferences.compute", value: "containers", basis: "user_stated", quote: "use containers" },
        { path: "cloud.regions", value: ["us-east-1"], basis: "inferred", rationale: "Default region" },
      ],
      msgs,
      4,
    );
    expect(r.skipped.map((s) => s.reason)).toEqual(["user_decided", "user_decided"]);
    expect(getTracked(r.ir, "preferences.compute")?.value).toBe("serverless");
  });

  it("skips values that would break the schema", () => {
    const r = applyAnalystUpdates(
      emptyRequirements("p1"),
      [
        { path: "cloud.regions", value: ["Ireland"], basis: "inferred", rationale: "x" },
        { path: "traffic.expectedUsers", value: -5, basis: "inferred", rationale: "x" },
        { path: "workload.type", value: "spaceship", basis: "inferred", rationale: "x" },
      ],
      msgs,
      1,
    );
    expect(r.applied).toEqual([]);
    expect(r.skipped.every((s) => s.reason === "invalid_value")).toBe(true);
  });

  it("rejects unknown paths at the schema boundary", () => {
    expect(
      analystOutputSchema.safeParse({
        reply: "x",
        updates: [{ path: "secrets.password", value: 1, basis: "inferred" }],
        questions: [],
      }).success,
    ).toBe(false);
  });
});

describe("applyUserDecision (IR-02, IR-04)", () => {
  it("set → specified by the user; approve/reject record who and when; clear → unknown", () => {
    const at = new Date("2026-11-30T10:00:00Z");
    let ir = applyAnalystUpdates(
      emptyRequirements("p"),
      [{ path: "data.stores", value: ["relational"], basis: "inferred", rationale: "orders" }],
      msgs,
      1,
    ).ir;
    ir = applyUserDecision(ir, { action: "approve", path: "data.stores" }, "u1", at, 2);
    expect(getTracked(ir, "data.stores")?.provenance).toMatchObject({
      state: "approved",
      decidedBy: "u1",
      decidedAt: at.toISOString(),
      revision: 2,
    });
    ir = applyUserDecision(
      ir,
      { action: "set", path: "cloud.regions", value: ["eu-west-1", "eu-central-1"] },
      "u1",
      at,
      3,
    );
    expect(state(ir, "cloud.regions")).toBe("specified");
    ir = applyUserDecision(ir, { action: "clear", path: "cloud.regions" }, "u1", at, 4);
    expect(getTracked(ir, "cloud.regions")).toMatchObject({ provenance: { state: "unknown" } });
    expect(getTracked(ir, "cloud.regions")?.value).toBeUndefined();
  });

  it("refuses invalid values and approving nothing", () => {
    const ir = emptyRequirements("p");
    expect(() =>
      applyUserDecision(
        ir,
        { action: "set", path: "availability.target", value: "five nines" },
        "u",
        new Date(),
        1,
      ),
    ).toThrow(DecisionError);
    expect(() =>
      applyUserDecision(ir, { action: "approve", path: "availability.target" }, "u", new Date(), 1),
    ).toThrow(DecisionError);
  });
});

describe("buildOpenQuestions (AI-07)", () => {
  it("asks at most 3, only about missing critical fields, preferring the agent's wording", () => {
    const ir = emptyRequirements("p");
    const qs = buildOpenQuestions(ir, [
      { path: "cloud.regions", question: "Where are your customers?" },
      { path: "budget.monthlyUsdMax", question: "Budget?" },
    ]);
    expect(qs).toHaveLength(3);
    expect(qs.map((q) => q.field)).toEqual(["workload.type", "cloud.regions", "traffic.expectedUsers"]);
    expect(qs[1]!.question).toBe("Where are your customers?");
    expect(qs[0]!.question).toMatch(/kind of system/);
  });

  it("asks nothing once critical requirements are known", () => {
    let ir = emptyRequirements("p");
    let rev = 1;
    for (const [path, value] of [
      ["workload.type", "api"],
      ["cloud.regions", ["eu-west-1"]],
      ["traffic.expectedUsers", 100],
      ["availability.target", "high"],
      ["data.classification", "internal"],
      ["security.publicExposure", "internal_only"],
      ["budget.priority", "balanced"],
      ["preferences.compute", "serverless"],
    ] as const)
      ir = applyUserDecision(ir, { action: "set", path, value }, "u", new Date(), rev++);
    expect(buildOpenQuestions(ir)).toEqual([]);
    expect(requirementsProgress(ir)).toBe(100);
  });
});

describe("requirementsProgress", () => {
  it("counts only user-specified or approved critical fields", () => {
    const { ir } = applyAnalystUpdates(
      emptyRequirements("p"),
      [
        {
          path: "workload.type",
          value: "web_application",
          basis: "user_stated",
          quote: "e-commerce application",
        },
        { path: "data.classification", value: "confidential", basis: "inferred", rationale: "payments" },
      ],
      msgs,
      1,
    );
    expect(requirementsProgress(ir)).toBe(13); // 1 of 8; the inferred one does not count until approved
  });
});
