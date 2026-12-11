import { CATALOG, type ResourceKind } from "../ir/catalog";
import type { ArchitectureIR, Resource } from "../ir/architecture-ir";
import { validateArchitecture, type ValidateOptions } from "../ir/validate";
import { alignedAttributes, block, file, hclString, objectAttribute } from "./hcl";
import {
  byText,
  NETWORK_KINDS,
  networkOutputNames,
  renderNetworkMain,
  renderNetworkOutputs,
  renderNetworkVariables,
  SUPPORTED_RELATIONSHIPS,
  type NetworkModel,
} from "./network";

/**
 * Template-based Terraform generation (docs/TERRAFORM_GENERATION.md, TF-01…TF-04). No model is involved: each catalog
 * kind has a typed template, properties map one to one, and anything unresolved or unsupported blocks generation
 * instead of falling back to a default.
 *
 * Coverage in this slice: the network layer (VPC, subnets, internet and NAT gateways, route tables and their routes
 * and associations). An architecture that contains any other kind is refused, so a partial tree is never presented
 * as the whole design.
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

  const supportedKinds = new Set<string>(NETWORK_KINDS);
  const unsupported = resources.filter((r) => !supportedKinds.has(r.kind));
  if (unsupported.length)
    blockers.push({
      code: "unsupported_kinds",
      message: `No Terraform template exists yet for: ${[...new Set(unsupported.map((r) => r.kind))].sort(byText).join(", ")}. Generation is refused rather than producing a partial tree.`,
      items: unsupported
        .map((r) => ({ resourceId: r.id, kind: r.kind }))
        .sort((a, b) => byText(a.resourceId, b.resourceId)),
    });

  const unsupportedRelationships = relationships.filter(
    (r) => !(SUPPORTED_RELATIONSHIPS as readonly string[]).includes(r.type),
  );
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
  return {
    ok: true,
    generatorVersion: GENERATOR_VERSION,
    files: renderTree(ir, { resources, relationships }),
  };
}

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

function renderTree(ir: ArchitectureIR, model: NetworkModel): GeneratedFile[] {
  const outputs = networkOutputNames(model);
  const files: GeneratedFile[] = [
    { path: "versions.tf", content: versionsTf(ir) },
    { path: "variables.tf", content: variablesTf(ir.provider.region.value as string) },
    { path: "locals.tf", content: localsTf() },
    { path: "main.tf", content: mainTf() },
    { path: "modules/network/main.tf", content: renderNetworkMain(model) },
    { path: "modules/network/variables.tf", content: renderNetworkVariables() },
    { path: "README.md", content: readme(ir, model) },
  ];
  if (outputs.length) {
    files.push({
      path: "outputs.tf",
      content: file(
        outputs.map(({ name, description }) =>
          block(
            `output "${name}"`,
            alignedAttributes([
              ["description", hclString(description)],
              ["value", `module.network.${name}`],
            ]),
          ),
        ),
      ),
    });
    files.push({ path: "modules/network/outputs.tf", content: renderNetworkOutputs(model) });
  }
  return files.sort((a, b) => byText(a.path, b.path));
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

function mainTf(): string {
  return file([
    block(
      'module "network"',
      alignedAttributes([
        ["source", hclString("./modules/network")],
        ["name_prefix", "local.name_prefix"],
      ]),
    ),
  ]);
}

function readme(ir: ArchitectureIR, model: NetworkModel): string {
  const count = (kind: string) => model.resources.filter((r) => r.kind === kind).length;
  const inferred = model.resources
    .flatMap((r) =>
      Object.entries(r.properties)
        .filter(([, p]) => p.provenance.state === "inferred")
        .map(([key]) => `${r.id}.${key}`),
    )
    .sort(byText);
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
    ...NETWORK_KINDS.map((kind) => `| ${kind} | ${count(kind)} |`),
    "",
    `Region: \`${ir.provider.region.value}\` · AWS provider \`${ir.provider.terraformProviderConstraint}\` · Terraform \`${TERRAFORM_REQUIRED_VERSION}\``,
    "",
    "## Assumptions Atlas made while writing this code",
    "",
    "- A `routes_via` relationship is written as the route table's default route (`0.0.0.0/0`); the architecture does not describe any other destination.",
    "- Each NAT gateway gets its own Elastic IP (`<id>_eip`). The Elastic IP is implied by the NAT gateway and is not a separate resource in the architecture.",
    "- When a VPC has exactly one internet gateway, its NAT gateways depend on it.",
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
