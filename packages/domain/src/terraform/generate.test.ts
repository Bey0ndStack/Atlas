import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { exampleArchitecture } from "../ir/examples";
import { GENERATOR_VERSION, generateTerraform, type Blocker, type GenerateResult } from "./generate";
import { networkOnlyExample } from "./fixtures";

const GOLDEN = path.join(__dirname, "golden/network-example");
const generate = (ir: unknown, approved = true) => generateTerraform({ ir, approved });
const must = (result: GenerateResult) => {
  if (!result.ok)
    throw new Error(`expected success, got ${JSON.stringify(result.blockers.map((b) => b.code))}`);
  return result.files;
};
const blockersOf = (result: GenerateResult): Blocker[] => (result.ok ? [] : result.blockers);
const codes = (result: GenerateResult) => blockersOf(result).map((b) => b.code);

describe("Terraform generation: golden files (TF-02, TF-03)", () => {
  it("produces exactly the reviewed golden tree for the network example", () => {
    const files = must(generate(networkOnlyExample()));
    if (process.env.UPDATE_GOLDEN) {
      for (const f of files) {
        mkdirSync(path.dirname(path.join(GOLDEN, f.path)), { recursive: true });
        writeFileSync(path.join(GOLDEN, f.path), f.content);
      }
    }
    for (const f of files) expect(f.content, f.path).toBe(readFileSync(path.join(GOLDEN, f.path), "utf8"));
    expect(files.map((f) => f.path)).toEqual([
      "README.md",
      "locals.tf",
      "main.tf",
      "modules/network/main.tf",
      "modules/network/outputs.tf",
      "modules/network/variables.tf",
      "outputs.tf",
      "variables.tf",
      "versions.tf",
    ]);
  });

  it("is deterministic: same input twice, and resource or relationship order does not matter", () => {
    const ir = networkOnlyExample();
    const first = must(generate(ir));
    expect(must(generate(ir))).toEqual(first);
    const shuffled = {
      ...ir,
      resources: [...(ir.resources ?? [])].reverse(),
      relationships: [...(ir.relationships ?? [])].reverse(),
    };
    expect(must(generate(shuffled))).toEqual(first);
  });

  it("writes the generator version into the README and never a clock value", () => {
    const readme = must(generate(networkOnlyExample())).find((f) => f.path === "README.md")!.content;
    expect(readme).toContain(`generator ${GENERATOR_VERSION}`);
    expect(readme).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(readme).toContain("never runs `terraform apply`");
  });
});

describe("Terraform generation: the gate (TF-01, TF-04)", () => {
  it("refuses an architecture version that is not approved", () => {
    expect(codes(generate(networkOnlyExample(), false))).toEqual(["not_approved"]);
  });

  it("refuses a document that does not match the schema", () => {
    expect(codes(generate({ nonsense: true }))).toContain("invalid_architecture");
  });

  it("refuses the full example and names every kind it has no template for", () => {
    const result = generate(exampleArchitecture());
    const unsupported = blockersOf(result).find((b) => b.code === "unsupported_kinds");
    expect(unsupported).toBeDefined();
    const kinds = (unsupported as Extract<Blocker, { code: "unsupported_kinds" }>).items.map((i) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(["aws.alb", "aws.ecs_service", "aws.rds_postgres"]));
    expect(result.ok).toBe(false);
  });

  it("refuses and names a required property that has no decided value, instead of defaulting it", () => {
    const ir = networkOnlyExample();
    const resources = (ir.resources ?? []).map((r) =>
      r.id === "private_a"
        ? {
            ...r,
            properties: {
              ...r.properties,
              cidr_block: {
                provenance: {
                  state: "unknown" as const,
                  source: { kind: "system" as const },
                  evidence: [],
                  revision: 1,
                },
              },
            },
          }
        : r,
    );
    const result = generate({ ...ir, resources });
    expect(result.ok).toBe(false);
    const unresolved = blockersOf(result).find((b) => b.code === "unresolved_properties") as Extract<
      Blocker,
      { code: "unresolved_properties" }
    >;
    expect(unresolved.items).toContainEqual({
      resourceId: "private_a",
      property: "cidr_block",
      state: "unknown",
    });
  });

  const rejectedProvenance = (p: object) => ({
    ...p,
    state: "rejected" as const,
    decidedBy: "u",
    decidedAt: "2026-01-01T00:00:00.000Z",
  });

  it("drops a rejected subnet and its rejected relationships from the tree", () => {
    const ir = networkOnlyExample();
    const resources = (ir.resources ?? []).map((r) =>
      r.id === "private_b" ? { ...r, provenance: rejectedProvenance(r.provenance) } : r,
    );
    const relationships = (ir.relationships ?? []).map((r) =>
      r.from === "private_b" || r.to === "private_b"
        ? { ...r, provenance: rejectedProvenance(r.provenance) }
        : r,
    );
    const main = must(generate({ ...ir, resources, relationships })).find(
      (f) => f.path === "modules/network/main.tf",
    )!.content;
    expect(main).not.toContain("private_b");
    expect(main).toContain('"private_a"');
  });

  it("refuses while a live relationship still points at a rejected resource, never dropping it silently", () => {
    const ir = networkOnlyExample();
    const resources = (ir.resources ?? []).map((r) =>
      r.id === "private_b" ? { ...r, provenance: rejectedProvenance(r.provenance) } : r,
    );
    const result = generate({ ...ir, resources });
    expect(result.ok).toBe(false);
    const finding = blockersOf(result).find((b) => b.code === "blocking_findings") as Extract<
      Blocker,
      { code: "blocking_findings" }
    >;
    expect(finding.findings.map((f) => f.ruleId)).toContain("ARCH-002");
  });

  it("cannot be made to emit HCL by text inside the architecture", () => {
    const ir = networkOnlyExample();
    const hostile = '10.0.0.0/16" }\nresource "aws_iam_user" "x" {}\n# ${file("/etc/passwd")} %{ if true }';
    const resources = (ir.resources ?? []).map((r) =>
      r.kind === "aws.vpc"
        ? {
            ...r,
            properties: { ...r.properties, cidr_block: { ...r.properties!.cidr_block!, value: hostile } },
          }
        : r,
    );
    const main = must(generate({ ...ir, resources })).find(
      (f) => f.path === "modules/network/main.tf",
    )!.content;
    // The hostile text stays inside one escaped string literal: no line starts a block it did not come from.
    const blockStarts = main.split("\n").filter((line) => line.startsWith("resource "));
    expect(
      blockStarts.every((l) =>
        /^resource "aws_(vpc|internet_gateway|subnet|eip|nat_gateway|route_table|route|route_table_association)" /.test(
          l,
        ),
      ),
    ).toBe(true);
    expect(main.split("\n").some((l) => l.startsWith('resource "aws_iam_user"'))).toBe(false);
    expect(main).toContain('cidr_block = "10.0.0.0/16\\" }\\nresource');
    expect(main).toContain("$${file(");
    expect(main).toContain("%%{ if true }");
    expect(main).not.toMatch(/(?<!\$)\$\{file/);
  });
});
