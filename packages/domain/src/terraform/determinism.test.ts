import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ArchitectureIRInput } from "../ir/architecture-ir";
import { exampleArchitecture } from "../ir/examples";
import { validateArchitecture } from "../ir/validate";
import { RULES } from "../rules/registry";
import { generateTerraform, type GeneratedFile } from "./generate";
import { fullStackExample, networkOnlyExample } from "./fixtures";

/**
 * The deterministic path (ADR-0015, the Terraform generator): no model, no clock, no randomness, no network.
 * These tests pin the properties that make its output reviewable and repeatable:
 *   1. the full-stack tree matches a reviewed golden tree, byte for byte
 *   2. the same architecture always yields the same bytes, in any input order
 *   3. generated files are clean (no clocks, no machine paths, no template leaks, stable formatting)
 *   4. the source of the deterministic core cannot reach for time, randomness, the network or the environment
 *   5. the rule registry stays well-formed and rule results do not depend on input order
 * Regenerate the golden tree with UPDATE_GOLDEN=1 and review the diff like code.
 */
const GOLDEN = path.join(__dirname, "golden/full-stack");

function generate(ir: ArchitectureIRInput): GeneratedFile[] {
  const result = generateTerraform({ ir, approved: true });
  if (!result.ok)
    throw new Error(`expected success, got ${JSON.stringify(result.blockers.map((b) => b.code))}`);
  return result.files;
}
const bytes = (files: GeneratedFile[]) => files.map((f) => `${f.path}\n${f.content}`).join("\n---\n");

/** Small seeded PRNG so "random" orders are reproducible when a test fails. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled<T>(items: readonly T[], rnd: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}
/** Same architecture, different array order and different property key order. */
function reordered(ir: ArchitectureIRInput, rnd: () => number): ArchitectureIRInput {
  return {
    ...ir,
    resources: shuffled(ir.resources ?? [], rnd).map((r) => ({
      ...r,
      properties: Object.fromEntries(shuffled(Object.entries(r.properties ?? {}), rnd)),
    })),
    relationships: shuffled(ir.relationships ?? [], rnd),
  };
}

describe("golden tree: full stack (network, edge, compute, data)", () => {
  it("produces exactly the reviewed golden tree", () => {
    const files = generate(fullStackExample());
    if (process.env.UPDATE_GOLDEN) {
      for (const f of files) {
        mkdirSync(path.dirname(path.join(GOLDEN, f.path)), { recursive: true });
        writeFileSync(path.join(GOLDEN, f.path), f.content);
      }
    }
    for (const f of files) expect(f.content, f.path).toBe(readFileSync(path.join(GOLDEN, f.path), "utf8"));
    const onDisk: string[] = [];
    (function walk(dir: string) {
      for (const name of readdirSync(dir)) {
        const p = path.join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else onDisk.push(path.relative(GOLDEN, p).split(path.sep).join("/"));
      }
    })(GOLDEN);
    // A stale golden file (a file the generator no longer writes) fails too.
    expect(onDisk.sort()).toEqual(files.map((f) => f.path).sort());
  });

  it("exercises all four template modules", () => {
    const paths = generate(fullStackExample()).map((f) => f.path);
    for (const m of ["network", "edge", "compute", "data"]) expect(paths).toContain(`modules/${m}/main.tf`);
  });
});

describe("determinism: same architecture, same bytes", () => {
  for (const [name, make] of [
    ["network only", networkOnlyExample],
    ["full stack", fullStackExample],
  ] as const) {
    it(`${name}: twice in a row`, () => {
      expect(bytes(generate(make()))).toBe(bytes(generate(make())));
    });

    it(`${name}: independent of resource, relationship and property order (25 seeded shuffles)`, () => {
      const base = bytes(generate(make()));
      const rnd = mulberry32(20261212);
      for (let i = 0; i < 25; i++)
        expect(bytes(generate(reordered(make(), rnd))), `shuffle #${i}`).toBe(base);
    });
  }

  it("has a stable content fingerprint (change it only together with the golden tree)", () => {
    const hash = createHash("sha256")
      .update(bytes(generate(fullStackExample())))
      .digest("hex");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(
      createHash("sha256")
        .update(bytes(generate(fullStackExample())))
        .digest("hex"),
    ).toBe(hash);
  });

  it("does not change when the clock or the process environment changes", () => {
    const before = bytes(generate(fullStackExample()));
    const saved = { TZ: process.env.TZ, LANG: process.env.LANG };
    try {
      process.env.TZ = "Pacific/Kiritimati";
      process.env.LANG = "tr_TR.UTF-8";
      expect(bytes(generate(fullStackExample()))).toBe(before);
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("returns the files in a stable, sorted order with no duplicates", () => {
    const paths = generate(fullStackExample()).map((f) => f.path);
    expect(paths).toEqual([...paths].sort());
    expect(new Set(paths).size).toBe(paths.length);
  });
});

describe("generated files are clean", () => {
  const files = generate(fullStackExample());
  for (const f of files) {
    it(`${f.path}: stable formatting and no leaks`, () => {
      expect(f.content.endsWith("\n"), "ends with a newline").toBe(true);
      expect(f.content.endsWith("\n\n"), "no blank line at the end").toBe(false);
      expect(f.content).not.toContain("\r");
      expect(f.content).not.toContain("\t");
      for (const [i, line] of f.content.split("\n").entries())
        expect(line, `trailing whitespace on line ${i + 1}`).toBe(line.trimEnd());
      // Nothing from the machine or the moment of generation.
      expect(f.content).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
      expect(f.content).not.toMatch(/\/(home|tmp|Users|root)\//);
      // Nothing from a failed template.
      expect(f.content).not.toMatch(/\bundefined\b|\bNaN\b|\[object Object\]/);
    });
  }

  it("never contains a credential-shaped value", () => {
    const all = files.map((f) => f.content).join("\n");
    expect(all).not.toMatch(/AKIA[0-9A-Z]{16}/);
    expect(all).not.toMatch(/aws_secret_access_key|-----BEGIN/i);
  });
});

describe("the deterministic core stays pure", () => {
  const root = path.join(__dirname, "..");
  const dirs = ["rules", "terraform", "ir", "architecture", "requirements"].map((d) => path.join(root, d));
  const FORBIDDEN: [string, RegExp][] = [
    ["a clock", /\bDate\.now\b|\bnew Date\(\s*\)|\bperformance\.now\b/],
    ["randomness", /\bMath\.random\b|\brandomUUID\b|\brandomBytes\b|\bgetRandomValues\b/],
    ["the network", /\bfetch\(|\bXMLHttpRequest\b|node:(https?|net|dns|tls)\b/],
    ["the environment", /\bprocess\.env\b/],
    ["timers", /\bsetTimeout\b|\bsetInterval\b/],
    ["the file system", /node:fs\b|from "fs"/],
  ];
  const sources: string[] = [];
  (function walk(dir: string) {
    for (const name of readdirSync(dir)) {
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name) && !p.includes(`${path.sep}golden${path.sep}`))
        sources.push(p);
    }
  })(dirs[0]!.replace(/rules$/, ""));
  const scanned = sources.filter((p) => dirs.some((d) => p.startsWith(d)));

  it("scans the sources it is meant to guard", () => {
    expect(scanned.length).toBeGreaterThan(20);
  });

  for (const [what, pattern] of FORBIDDEN) {
    it(`reaches for no ${what}`, () => {
      const hits = scanned.flatMap((f) =>
        readFileSync(f, "utf8")
          .split("\n")
          .flatMap((line, i) =>
            // Allow mentions in comments; flag code.
            !/^\s*(\/\/|\*|\/\*)/.test(line) && pattern.test(line)
              ? [`${path.relative(root, f)}:${i + 1}: ${line.trim()}`]
              : [],
          ),
      );
      expect(hits, `Deterministic code must not use ${what}:\n${hits.join("\n")}`).toEqual([]);
    });
  }
});

describe("rules: well-formed and order-independent", () => {
  it("every rule has a unique id, a name, a severity, guidance and a reference", () => {
    const ids = RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of RULES) {
      expect(r.id, "id").toMatch(/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i);
      expect(["critical", "high", "medium", "low", "info"], r.id).toContain(r.severity);
      expect(r.name.length, `${r.id} name`).toBeGreaterThan(3);
      expect(r.description.length, `${r.id} description`).toBeGreaterThan(10);
      expect(r.remediation.length, `${r.id} remediation`).toBeGreaterThan(10);
      expect(r.requiredEvidence.length, `${r.id} required evidence`).toBeGreaterThan(5);
      expect(Number.isInteger(r.version) && r.version >= 1, `${r.id} version`).toBe(true);
      expect(r.references.length, `${r.id} has a reference`).toBeGreaterThan(0);
      for (const ref of r.references) {
        // External references are https; Atlas's own references point into the repository docs.
        const ok = ref.publisher === "Atlas" ? /^(https:\/\/|\/docs\/)/ : /^https:\/\//;
        expect(ref.url, `${r.id} reference`).toMatch(ok);
      }
      // ADR-0015: structural and provenance rules are always on; only policy rules can be disabled per organization.
      if (r.category === "structure" || r.category === "provenance")
        expect(r.canDisable, `${r.id} is ${r.category} and must always run`).toBe(false);
    }
  });

  it("findings do not depend on the order resources or relationships are listed in", () => {
    const facts = { availability: "high", exposure: "internet_facing", classification: "internal" } as const;
    // A database that breaks several rules, so there is something to compare.
    const base = exampleArchitecture();
    const weakDb = {
      ...base,
      resources: (base.resources ?? []).map((r) =>
        r.id === "app_db"
          ? {
              ...r,
              properties: {
                ...r.properties,
                publicly_accessible: { ...r.properties?.publicly_accessible!, value: true },
                storage_encrypted: { ...r.properties?.storage_encrypted!, value: false },
                multi_az: { ...r.properties?.multi_az!, value: false },
              },
            }
          : r,
      ),
    };
    const run = (ir: ArchitectureIRInput) =>
      validateArchitecture(ir, { requirements: facts }).findings.map(
        (f) => `${f.ruleId}|${[...f.resourceIds].sort().join(",")}|${f.severity}|${f.message}`,
      );
    const expected = [...run(weakDb)].sort();
    expect(expected.length).toBeGreaterThanOrEqual(2);
    const rnd = mulberry32(7);
    for (let i = 0; i < 15; i++)
      expect([...run(reordered(weakDb, rnd))].sort(), `shuffle #${i}`).toEqual(expected);
  });

  it("evaluating twice gives identical findings in identical order", () => {
    const facts = { availability: "high", exposure: "internet_facing", classification: "internal" } as const;
    const run = () => validateArchitecture(exampleArchitecture(), { requirements: facts }).findings;
    expect(run()).toEqual(run());
    expect(run().map((f) => f.id)).toEqual(run().map((f) => f.id)); // finding ids are derived, not random
  });
});
