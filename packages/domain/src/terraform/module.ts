import type { Attribute } from "./hcl";
import type { ArchModel } from "./common";

/** An input variable of a generated Terraform module, wired in the root `main.tf` from another module's output. */
export type ModuleInput = {
  name: string;
  description: string;
  /** Always `map(string)` today: Atlas resource id → Terraform id or ARN. */
  type: "map(string)";
  from: { module: string; output: string };
};

/** An output map: Atlas resource id → Terraform expression. Written as `value = { id = expr, … }`. */
export type ModuleOutput = { name: string; description: string; entries: Attribute[] };

export type RenderedModule = {
  /** Content of `modules/<name>/main.tf`. */
  main: string;
  outputs: ModuleOutput[];
  /** Plain sentences for the generated README ("Atlas assumed …"). */
  assumptions: string[];
  /** Resources the template cannot express faithfully. Any refusal blocks generation; nothing is dropped silently. */
  refusals: { resourceId: string; reason: string }[];
};

/**
 * One generated Terraform module. Every module also receives `var.name_prefix`. A relationship is handled by the module
 * that owns its `from` resource, and only the types listed in `relationships` are accepted there.
 */
export type TemplateModule = {
  name: string;
  kinds: readonly string[];
  relationships: readonly string[];
  inputs: ModuleInput[];
  render(model: ArchModel): RenderedModule;
};

/** Inputs shared by every module that sits on top of the network module. */
export const NETWORK_MODULE_INPUTS: ModuleInput[] = [
  {
    name: "vpc_ids",
    description: "VPC ids by Atlas resource id.",
    type: "map(string)",
    from: { module: "network", output: "vpc_ids" },
  },
  {
    name: "subnet_ids",
    description: "Subnet ids by Atlas resource id.",
    type: "map(string)",
    from: { module: "network", output: "subnet_ids" },
  },
  {
    name: "security_group_ids",
    description: "Security group ids by Atlas resource id.",
    type: "map(string)",
    from: { module: "network", output: "security_group_ids" },
  },
];
