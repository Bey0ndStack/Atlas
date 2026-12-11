import { CATALOG, type ResourceKind } from "../ir/catalog";
import type { ArchitectureIR, Resource } from "../ir/architecture-ir";
import { validateArchitecture, type ValidateOptions } from "../ir/validate";
import { alignedAttributes, block, file, hclString, objectAttribute } from "./hcl";
import { byText, type ArchModel } from "./common";
import type { TemplateModule } from "./module";
import { TEMPLATE_MODULES } from "./modules";

/**
 * Template-based Terraform generation (docs/TERRAFORM_GENERATION.md, TF-01…TF-04). No model is involved: each catalog
 * kind has a typed template, properties map one to one, and anything unresolved or unsupported blocks generation
 * instead of falling back to a default.
 *
 * Coverage is whatever the registered template modules (modules.ts) cover. An architecture that contains any other
 * kind is refused, so a partial tree is never presented as the whole design.
 */
export const GENERATOR_VERSION = "0.1.0";

/** Generator policy, not an IR property: the Terraform CLI version the tree is written for. */
export const TERRAFORM_REQUIRED_VERSION = ">= 1.6.0";

export type GenerateInput = {
  /** The Architecture IR document. It is validated again here; the caller's validation is not trusted. */
  ir: unknown;
  /** Whether this exact version is the approved one. Approval is stored outside the IR, so the caller states it. */
  approved: boolean;
  /** Requirement facts and organization rule settings, as used when the version was validated. */
  validation?: ValidateOptions;
};

export type GeneratedFile = { path: string; content: string };

export type Blocker =
  | { code: "not_approved"; message: string }
  | { code: "invalid_architecture"; message: string; findings: FindingRef[] }
  | { code: "blocking_findings"; message: string; findings: FindingRef[] }
  | { code: "unsupported_kinds"; message: string; items: { resourceId: string; kind: string }[] }
  | { code: "unsupported_relationships"; message: string; items: { relationshipId: string; type: string }[] }
  | {
      code: "unresolved_properties";
      message: string;
      items: { resourceId: string; property: string; state: string }[];
    }
  | { code: "template_refusals"; message: string; items: { resourceId: string; reason: string }[] }
  | { code: "duplicate_relationship_ids"; message: string; items: { relationshipId: string }[] };

export type FindingRef = { id: string; ruleId: string; resourceIds: string[]; message: string };

export type GenerateResult =
  | { ok: true; generatorVersion: string; files: GeneratedFile[] }
  | { ok: false; generatorVersion: string; blockers: Blocker[] };

/** A value that may be written to Terraform. `inferred` is allowed (validation decides high-impact cases). */
const USABLE_STATES = new Set(["specified", "approved", "inferred"]);

const findingRef = (f: {
  id: string;
  ruleId: string;
  resourceIds: string[];
  message: string;
}): FindingRef => ({
  id: f.id,
  ruleId: f.ruleId,
  resourceIds: f.resourceIds,
  message: f.message,
});

export function generateTerraform(input: GenerateInput): GenerateResult {
  const refuse = (blockers: Blocker[]): GenerateResult => ({
    ok: false,
    generatorVersion: GENERATOR_VERSION,
    blockers,
  });
  const blockers: Blocker[] = [];

  if (!input.approved)
    blockers.push({
      code: "not_approved",
      message: "Terraform is generated only from an approved architecture version.",
    });

  const validation = validateArchitecture(input.ir, input.validation);
  if (!validation.valid || !validation.ir) {
    blockers.push({
      code: "invalid_architecture",
      message: "The architecture does not match the Architecture IR schema.",
      findings: validation.findings.map(findingRef),
    });
    return refuse(blockers);
  }
  if (!validation.generatable)
    blockers.push({
      code: "blocking_findings",
      message: "Resolve blocking findings before generating Terraform.",
      findings: validation.findings.filter((f) => f.blocking).map(findingRef),
    });

  const ir = validation.ir;
  // Rejected items are kept for history only and are ignored, exactly as the validator ignores them.
  const resources = ir.resources.filter((r) => r.provenance.state !== "rejected");
  const included = new Set(resources.map((r) => r.id));
  const relationships = ir.relationships.filter(
    (r) => r.provenance.state !== "rejected" && included.has(r.from) && included.has(r.to),
  );

  const supportedKinds = new Set<string>(TEMPLATE_MODULES.flatMap((m) => m.kinds));
  const unsupported = resources.filter((r) => !supportedKinds.has(r.kind));
  if (unsupported.length)
    blockers.push({
      code: "unsupported_kinds",
      message: `No Terraform template exists yet for: ${[...new Set(unsupported.map((r) => r.kind))].sort(byText).join(", ")}. Generation is refused rather than producing a partial tree.`,
      items: unsupported
        .map((r) => ({ resourceId: r.id, kind: r.kind }))
        .sort((a, b) => byText(a.resourceId, b.resourceId)),
    });

  const kindOf = new Map(resources.map((r) => [r.id, r.kind]));
  const accepted = (type: string, fromKind: string | undefined) =>
    TEMPLATE_MODULES.some(
      (m) => fromKind !== undefined && m.kinds.includes(fromKind) && m.relationships.includes(type),
    );
  const unsupportedRelationships = relationships.filter((r) => !accepted(r.type, kindOf.get(r.from)));
  if (unsupportedRelationships.length && !unsupported.length)
    blockers.push({
      code: "unsupported_relationships",
      message: "These relationships have no Terraform mapping yet and would be dropped silently.",
      items: unsupportedRelationships
        .map((r) => ({ relationshipId: r.id, type: r.type }))
        .sort((a, b) => byText(a.relationshipId, b.relationshipId)),
    });

  const unresolved = unresolvedProperties(ir, resources);
  if (unresolved.length)
    blockers.push({
      code: "unresolved_properties",
      message: "These properties have no decided value. Terraform never guesses them.",
      items: unresolved,
    });

  const seen = new Set<string>();
  const duplicates = relationships.filter((r) => (seen.has(r.id) ? true : (seen.add(r.id), false)));
  if (duplicates.length)
    blockers.push({
      code: "duplicate_relationship_ids",
      message: "Relationship ids become Terraform names and must be unique.",
      items: duplicates.map((r) => ({ relationshipId: r.id })),
    });

  if (blockers.length) return refuse(blockers);

  const model: ArchModel = { resources, relationships };
  const rendered = activeModules(model).map((module) => ({ module, out: module.render(model) }));
  const refusals = rendered.flatMap(({ out }) => out.refusals);
  if (refusals.length)
    return refuse([
      {
        code: "template_refusals",
        message:
          "A template cannot express these resources faithfully, so generation is refused instead of guessing.",
        items: refusals.sort((a, b) => byText(a.resourceId, b.resourceId)),
      },
    ]);
  return { ok: true, generatorVersion: GENERATOR_VERSION, files: renderTree(ir, rendered) };
}

const activeModules = (model: ArchModel): TemplateModule[] =>
  TEMPLATE_MODULES.filter((m) => model.resources.some((r) => m.kinds.includes(r.kind)));

/** Required catalog properties without a usable value, plus the provider region. Sorted for stable output. */
function unresolvedProperties(ir: ArchitectureIR, resources: Resource[]) {
  const items: { resourceId: string; property: string; state: string }[] = [];
  const region = ir.provider.region;
  if (region.value === undefined || !USABLE_STATES.has(region.provenance.state))
    items.push({ resourceId: "provider", property: "region", state: region.provenance.state });
  for (const r of resources) {
    const spec = CATALOG[r.kind as ResourceKind];
    if (!spec) continue;
    for (const [key, property] of Object.entries(spec.properties)) {
      if (!property.required) continue;
      const tracked = r.properties[key];
      if (!tracked) items.push({ resourceId: r.id, property: key, state: "missing" });
      else if (tracked.value === undefined || !USABLE_STATES.has(tracked.provenance.state))
        items.push({ resourceId: r.id, property: key, state: tracked.provenance.state });
    }
  }
  return items.sort((a, b) => byText(a.resourceId, b.resourceId) || byText(a.property, b.property));
}

type RenderedEntry = { module: TemplateModule; out: ReturnType<TemplateModule["render"]> };

function renderTree(ir: ArchitectureIR, rendered: RenderedEntry[]): GeneratedFile[] {
  const files: GeneratedFile[] = [
    { path: "versions.tf", content: versionsTf(ir) },
    { path: "variables.tf", content: variablesTf(ir.provider.region.value as string) },
    { path: "locals.tf", content: localsTf() },
    { path: "main.tf", content: mainTf(rendered.map((r) => r.module)) },
    { path: "README.md", content: readme(ir, rendered) },
  ];
  const rootOutputs: string[][] = [];
  for (const { module, out } of rendered) {
    files.push({ path: `modules/${module.name}/main.tf`, content: out.main });
    files.push({ path: `modules/${module.name}/variables.tf`, content: moduleVariables(module) });
    files.push({ path: `modules/${module.name}/outputs.tf`, content: moduleOutputs(out.outputs) });
    for (const o of out.outputs)
      rootOutputs.push(
        block(
          `output "${o.name}"`,
          alignedAttributes([
            ["description", hclString(o.description)],
            ["value", `module.${module.name}.${o.name}`],
          ]),
        ),
      );
  }
  if (rootOutputs.length) files.push({ path: "outputs.tf", content: file(rootOutputs) });
  return files.sort((a, b) => byText(a.path, b.path));
}

function moduleVariables(module: TemplateModule): string {
  const variable = (name: string, description: string, type: string) =>
    block(
      `variable "${name}"`,
      alignedAttributes([
        ["description", hclString(description)],
        ["type", type],
      ]),
    );
  return file([
    variable("name_prefix", "Prefix for resource Name tags, <project>-<environment>.", "string"),
    ...module.inputs.map((i) => variable(i.name, i.description, i.type)),
  ]);
}

function moduleOutputs(outputs: RenderedEntry["out"]["outputs"]): string {
  return file(
    outputs.map((o) =>
      block(`output "${o.name}"`, [
        ...alignedAttributes([["description", hclString(o.description)]]),
        "",
        ...(o.entries.length ? objectAttribute("value", o.entries) : ["value = {}"]),
      ]),
    ),
  );
}

function versionsTf(ir: ArchitectureIR): string {
  return file([
    block("terraform", [
      ...alignedAttributes([["required_version", hclString(TERRAFORM_REQUIRED_VERSION)]]),
      "",
      ...block(
        "required_providers",
        objectAttribute("aws", [
          ["source", hclString("hashicorp/aws")],
          ["version", hclString(ir.provider.terraformProviderConstraint)],
        ]),
      ),
    ]),
    block('provider "aws"', alignedAttributes([["region", "var.aws_region"]])),
  ]);
}

function variablesTf(region: string): string {
  const variable = (name: string, description: string, extra: [string, string][] = []) =>
    block(
      `variable "${name}"`,
      alignedAttributes([["description", hclString(description)], ["type", "string"], ...extra]),
    );
  return file([
    variable("aws_region", "AWS region to deploy into.", [["default", hclString(region)]]),
    variable("project", "Project name used in resource Name tags."),
    variable("environment", "Environment name used in resource Name tags, for example dev or prod."),
  ]);
}

function localsTf(): string {
  // The interpolation is intentional and fixed: it is Terraform syntax written by the generator, not IR text.
  const prefix = '"${var.project}-${var.environment}"';
  return file([block("locals", alignedAttributes([["name_prefix", prefix]]))]);
}

function mainTf(modules: TemplateModule[]): string {
  return file(
    modules.map((m) =>
      block(
        `module "${m.name}"`,
        alignedAttributes([
          ["source", hclString(`./modules/${m.name}`)],
          ["name_prefix", "local.name_prefix"],
          ...m.inputs.map((i): [string, string] => [i.name, `module.${i.from.module}.${i.from.output}`]),
        ]),
      ),
    ),
  );
}

function readme(ir: ArchitectureIR, rendered: RenderedEntry[]): string {
  const resources = rendered.flatMap(({ module }) => module.kinds);
  const all = ir.resources.filter((r) => r.provenance.state !== "rejected");
  const count = (kind: string) => all.filter((r) => r.kind === kind).length;
  const inferred = all
    .flatMap((r) =>
      Object.entries(r.properties)
        .filter(([, p]) => p.provenance.state === "inferred")
        .map(([key]) => `${r.id}.${key}`),
    )
    .sort(byText);
  const assumptions = [...new Set(rendered.flatMap(({ out }) => out.assumptions))];
  const lines = [
    "# Terraform for your Atlas architecture",
    "",
    `Generated by Atlas generator ${GENERATOR_VERSION} from architecture version ${ir.version} (project ${ir.projectId}, requirements revision ${ir.requirementsRevision}).`,
    "The same architecture version and generator version always produce exactly these files.",
    "",
    "## What is in this tree",
    "",
    "| Resource kind | Count |",
    "| --- | --- |",
    ...resources.filter((k) => count(k) > 0).map((kind) => `| ${kind} | ${count(kind)} |`),
    "",
    `Region: \`${ir.provider.region.value}\` · AWS provider \`${ir.provider.terraformProviderConstraint}\` · Terraform \`${TERRAFORM_REQUIRED_VERSION}\``,
    "",
    "## Assumptions Atlas made while writing this code",
    "",
    ...assumptions.map((a) => `- ${a}`),
    inferred.length
      ? `- These values were inferred rather than specified; review them: ${inferred.map((v) => `\`${v}\``).join(", ")}.`
      : "- Every value written here was specified or approved by a person.",
    "",
    "## How to use it",
    "",
    "```sh",
    "terraform init",
    'terraform plan -var="project=<name>" -var="environment=<env>"',
    "```",
    "",
    "Atlas never runs `terraform apply`. Review the plan, then apply it yourself if it matches your intent.",
    "",
  ];
  return lines.join("\n");
}
