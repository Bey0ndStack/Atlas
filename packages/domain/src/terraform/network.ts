import type { Resource } from "../ir/architecture-ir";
import { byText, nameTag, ofKind, parentOf, ref, text, type ArchModel } from "./common";
import type { RenderedModule, TemplateModule } from "./module";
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

/** The relationships a template can express; the gate reports any other type as unsupported. */
export const SUPPORTED_RELATIONSHIPS = ["routes_via", "associated_with"] as const;

/** Terraform for `modules/network/main.tf`: one block per resource, in a fixed order, separated by blank lines. */
function renderNetworkMain(model: ArchModel): string {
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

const OUTPUTS: { name: string; kind: NetworkKind; type: string; description: string }[] = [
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

/** The network layer. Its three maps feed the other modules; empty maps are still written so wiring never breaks. */
export const networkModule: TemplateModule = {
  name: "network",
  kinds: NETWORK_KINDS,
  relationships: SUPPORTED_RELATIONSHIPS,
  inputs: [],
  render(model: ArchModel): RenderedModule {
    return {
      main: renderNetworkMain(model),
      outputs: OUTPUTS.map(({ name, kind, type, description }) => ({
        name,
        description,
        entries: ofKind(model, kind).map((r): Attribute => [r.id, ref(type, r.id)]),
      })),
      assumptions: [
        "A `routes_via` relationship is written as the route table's default route (`0.0.0.0/0`); the architecture does not describe any other destination.",
        "Each NAT gateway gets its own Elastic IP (`<id>_eip`). The Elastic IP is implied by the NAT gateway and is not a separate resource in the architecture.",
        "When a VPC has exactly one internet gateway, its NAT gateways depend on it.",
      ],
      refusals: [],
    };
  },
};
