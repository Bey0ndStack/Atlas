import type { Relationship, Resource } from "../ir/architecture-ir";
import {
  alignedAttributes,
  block,
  file,
  hclList,
  hclObject,
  hclString,
  objectAttribute,
  type Attribute,
} from "./hcl";

/** Kinds this generator slice has templates for. Anything else is refused, never skipped (TF-04). */
export const NETWORK_KINDS = [
  "aws.vpc",
  "aws.internet_gateway",
  "aws.subnet",
  "aws.nat_gateway",
  "aws.route_table",
] as const;
export type NetworkKind = (typeof NETWORK_KINDS)[number];

/** Resources and relationships that take part in the design (rejected ones are already removed). */
export type NetworkModel = { resources: Resource[]; relationships: Relationship[] };

/** Code-unit comparison: the same order on every machine and locale (localeCompare would not be). */
export const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const ref = (type: string, id: string, attribute = "id") => `${type}.${id}.${attribute}`;
const nameTag = (id: string) => hclObject([["Name", `"\${var.name_prefix}-${id}"`]]);

export class GeneratorInvariantError extends Error {}

function text(resource: Resource, key: string): string {
  const value = resource.properties[key]?.value;
  if (value === undefined)
    throw new GeneratorInvariantError(`${resource.id}.${key} was not resolved; the gate should have refused`);
  return String(value);
}

function parentOf(model: NetworkModel, resource: Resource, kind: NetworkKind): Resource {
  const parent = model.resources.find((r) => r.id === resource.parentId);
  if (!parent || parent.kind !== kind)
    throw new GeneratorInvariantError(
      `${resource.id} is not placed inside a ${kind}; the gate should have refused`,
    );
  return parent;
}

const ofKind = (model: NetworkModel, kind: NetworkKind) =>
  model.resources.filter((r) => r.kind === kind).sort((a, b) => byText(a.id, b.id));

/** The relationships a template can express; the gate reports any other type as unsupported. */
export const SUPPORTED_RELATIONSHIPS = ["routes_via", "associated_with"] as const;

/** Terraform for `modules/network/main.tf`: one block per resource, in a fixed order, separated by blank lines. */
export function renderNetworkMain(model: NetworkModel): string {
  const blocks: string[][] = [];

  for (const vpc of ofKind(model, "aws.vpc"))
    blocks.push(
      block(
        `resource "aws_vpc" "${vpc.id}"`,
        alignedAttributes([
          ["cidr_block", hclString(text(vpc, "cidr_block"))],
          ["tags", nameTag(vpc.id)],
        ]),
      ),
    );

  for (const igw of ofKind(model, "aws.internet_gateway")) {
    const vpc = parentOf(model, igw, "aws.vpc");
    blocks.push(
      block(
        `resource "aws_internet_gateway" "${igw.id}"`,
        alignedAttributes([
          ["vpc_id", ref("aws_vpc", vpc.id)],
          ["tags", nameTag(igw.id)],
        ]),
      ),
    );
  }

  for (const subnet of ofKind(model, "aws.subnet")) {
    const vpc = parentOf(model, subnet, "aws.vpc");
    blocks.push(
      block(
        `resource "aws_subnet" "${subnet.id}"`,
        alignedAttributes([
          ["vpc_id", ref("aws_vpc", vpc.id)],
          ["cidr_block", hclString(text(subnet, "cidr_block"))],
          ["availability_zone", hclString(text(subnet, "availability_zone"))],
          ["tags", nameTag(subnet.id)],
        ]),
      ),
    );
  }

  for (const nat of ofKind(model, "aws.nat_gateway")) {
    const subnet = parentOf(model, nat, "aws.subnet");
    const vpc = parentOf(model, subnet, "aws.vpc");
    // A public NAT gateway needs an Elastic IP; it is implied by the NAT gateway, not a separate IR resource.
    blocks.push(
      block(
        `resource "aws_eip" "${nat.id}_eip"`,
        alignedAttributes([
          ["domain", hclString("vpc")],
          ["tags", nameTag(`${nat.id}_eip`)],
        ]),
      ),
    );
    const attributes: Attribute[] = [
      ["allocation_id", ref("aws_eip", `${nat.id}_eip`)],
      ["subnet_id", ref("aws_subnet", subnet.id)],
      ["tags", nameTag(nat.id)],
    ];
    const gateways = ofKind(model, "aws.internet_gateway").filter((g) => g.parentId === vpc.id);
    // AWS recommends creating the internet gateway first; stated only when the VPC has exactly one.
    const dependsOn =
      gateways.length === 1
        ? ["", `depends_on = ${hclList([`aws_internet_gateway.${gateways[0]!.id}`])}`]
        : [];
    blocks.push(
      block(`resource "aws_nat_gateway" "${nat.id}"`, [...alignedAttributes(attributes), ...dependsOn]),
    );
  }

  for (const table of ofKind(model, "aws.route_table")) {
    const vpc = parentOf(model, table, "aws.vpc");
    blocks.push(
      block(
        `resource "aws_route_table" "${table.id}"`,
        alignedAttributes([
          ["vpc_id", ref("aws_vpc", vpc.id)],
          ["tags", nameTag(table.id)],
        ]),
      ),
    );
  }

  const kindOf = new Map(model.resources.map((r) => [r.id, r.kind]));
  const relationships = [...model.relationships].sort((a, b) => byText(a.id, b.id));

  // `routes_via` is the table's default route (0.0.0.0/0); the IR carries no other destination.
  for (const rel of relationships.filter((r) => r.type === "routes_via")) {
    const target = kindOf.get(rel.to);
    const via: Attribute =
      target === "aws.internet_gateway"
        ? ["gateway_id", ref("aws_internet_gateway", rel.to)]
        : ["nat_gateway_id", ref("aws_nat_gateway", rel.to)];
    blocks.push(
      block(
        `resource "aws_route" "${rel.id}"`,
        alignedAttributes([
          ["route_table_id", ref("aws_route_table", rel.from)],
          ["destination_cidr_block", hclString("0.0.0.0/0")],
          via,
        ]),
      ),
    );
  }

  for (const rel of relationships.filter((r) => r.type === "associated_with"))
    blocks.push(
      block(
        `resource "aws_route_table_association" "${rel.id}"`,
        alignedAttributes([
          ["route_table_id", ref("aws_route_table", rel.from)],
          ["subnet_id", ref("aws_subnet", rel.to)],
        ]),
      ),
    );

  return file(blocks);
}

export function renderNetworkVariables(): string {
  return file([
    block(
      'variable "name_prefix"',
      alignedAttributes([
        ["description", hclString("Prefix for resource Name tags, <project>-<environment>.")],
        ["type", "string"],
      ]),
    ),
  ]);
}

const OUTPUT_GROUPS: { name: string; kind: NetworkKind; type: string; description: string }[] = [
  { name: "vpc_ids", kind: "aws.vpc", type: "aws_vpc", description: "VPC ids by Atlas resource id." },
  {
    name: "subnet_ids",
    kind: "aws.subnet",
    type: "aws_subnet",
    description: "Subnet ids by Atlas resource id.",
  },
  {
    name: "route_table_ids",
    kind: "aws.route_table",
    type: "aws_route_table",
    description: "Route table ids by Atlas resource id.",
  },
];

/** Outputs: Terraform ids by Atlas resource id, only for kinds that exist. */
export function renderNetworkOutputs(model: NetworkModel): string {
  const blocks: string[][] = [];
  for (const { name, kind, type, description } of OUTPUT_GROUPS) {
    const members = ofKind(model, kind);
    if (!members.length) continue;
    blocks.push(
      block(`output "${name}"`, [
        ...alignedAttributes([["description", hclString(description)]]),
        "",
        ...objectAttribute(
          "value",
          members.map((m): Attribute => [m.id, ref(type, m.id)]),
        ),
      ]),
    );
  }
  return blocks.length ? file(blocks) : "";
}

/** Names of the module outputs that exist for this model, used to wire the root outputs. */
export function networkOutputNames(model: NetworkModel): { name: string; description: string }[] {
  return OUTPUT_GROUPS.filter((g) => ofKind(model, g.kind).length > 0).map(({ name, description }) => ({
    name,
    description,
  }));
}
