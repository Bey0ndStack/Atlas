import type { Relationship, Resource } from "../ir/architecture-ir";
import { hclObject } from "./hcl";

/** Resources and relationships that take part in the design (rejected ones are already removed). */
export type ArchModel = { resources: Resource[]; relationships: Relationship[] };

/** Code-unit comparison: the same order on every machine and locale (localeCompare would not be). */
export const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A reference expression such as `aws_vpc.main.id`. */
export const ref = (type: string, id: string, attribute = "id") => `${type}.${id}.${attribute}`;

/** `{ Name = "${var.name_prefix}-<id>" }`, the single tag every resource gets. */
export const nameTag = (id: string) => hclObject([["Name", `"\${var.name_prefix}-${id}"`]]);

/** Raised when the gate should have refused earlier. It is a bug, never user input. */
export class GeneratorInvariantError extends Error {}

/** The decided value of a property as text. The gate guarantees it exists. */
export function text(resource: Resource, key: string): string {
  const value = resource.properties[key]?.value;
  if (value === undefined)
    throw new GeneratorInvariantError(`${resource.id}.${key} was not resolved; the gate should have refused`);
  return String(value);
}

export function parentOf(model: ArchModel, resource: Resource, kind: string): Resource {
  const parent = model.resources.find((r) => r.id === resource.parentId);
  if (!parent || parent.kind !== kind)
    throw new GeneratorInvariantError(
      `${resource.id} is not placed inside a ${kind}; the gate should have refused`,
    );
  return parent;
}

/** Resources of one kind, sorted by id. */
export const ofKind = (model: ArchModel, kind: string) =>
  model.resources.filter((r) => r.kind === kind).sort((a, b) => byText(a.id, b.id));

/** Relationships of one type whose `from` resource has the given kind, sorted by id. */
export const relationshipsFrom = (model: ArchModel, type: string, fromKind?: string) => {
  const kindOf = new Map(model.resources.map((r) => [r.id, r.kind]));
  return model.relationships
    .filter((r) => r.type === type && (!fromKind || kindOf.get(r.from) === fromKind))
    .sort((a, b) => byText(a.id, b.id));
};

/**
 * Names of the network module's output maps, by Atlas resource id. Every non-network module receives these three as
 * input variables, so a resource in another module is referenced as `var.subnet_ids["private_a"]`.
 */
export const NETWORK_INPUT_NAMES = ["vpc_ids", "subnet_ids", "security_group_ids"] as const;
export type NetworkInputName = (typeof NETWORK_INPUT_NAMES)[number];

/** A reference to a network resource from another module. */
export const networkRef = (input: NetworkInputName, id: string) => `var.${input}["${id}"]`;
