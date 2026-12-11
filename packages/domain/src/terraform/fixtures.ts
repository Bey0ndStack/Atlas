import { exampleArchitecture } from "../ir/examples";
import type { ArchitectureIRInput } from "../ir/architecture-ir";
import { NETWORK_KINDS } from "./network";

/** The example architecture reduced to the resources this generator slice has templates for. */
export function networkOnlyExample(): ArchitectureIRInput {
  const ir = exampleArchitecture();
  const kinds = new Set<string>(NETWORK_KINDS);
  const resources = (ir.resources ?? []).filter((r) => kinds.has(r.kind));
  const ids = new Set(resources.map((r) => r.id));
  return {
    ...ir,
    resources,
    relationships: (ir.relationships ?? []).filter((r) => ids.has(r.from) && ids.has(r.to)),
  };
}
