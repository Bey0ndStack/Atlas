import { exampleArchitecture } from "../ir/examples";
import type { ArchitectureIRInput } from "../ir/architecture-ir";
import type { Provenance } from "../ir/provenance";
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

const approved: Provenance = {
  state: "approved",
  source: { kind: "user" },
  evidence: [],
  decidedBy: "fixture-user",
  decidedAt: "2026-01-01T00:00:00.000Z",
  revision: 1,
};
const prop = (value: string | number | boolean) => ({ value, provenance: approved });

/**
 * A complete, generatable architecture that exercises every template module (network, edge, compute, data):
 * the example architecture with its security groups wired (`secured_by`), a plain-HTTP listener (no certificate
 * is modeled yet), and the `connects_to` relationship removed (it has no Terraform mapping and is refused by
 * design; see generate.test.ts). Used by the golden-tree and determinism tests.
 */
export function fullStackExample(): ArchitectureIRInput {
  const ir = exampleArchitecture();
  const securityGroup = (id: string, properties: Record<string, string>) => ({
    id,
    kind: "aws.security_group" as const,
    name: id,
    parentId: "main_vpc",
    properties: Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, prop(v)])),
    provenance: approved,
  });
  const securedBy = (id: string, from: string, to: string) => ({
    id,
    type: "secured_by" as const,
    from,
    to,
    provenance: approved,
  });
  const resources = (ir.resources ?? []).map((r) =>
    r.id === "web_alb" ? { ...r, properties: { ...r.properties, listener_protocol: prop("HTTP") } } : r,
  );
  return {
    ...ir,
    resources: [
      ...resources,
      securityGroup("alb_sg", {
        description: "Public web traffic",
        ingress_cidr_blocks: "0.0.0.0/0",
        ingress_ports: "80",
      }),
      securityGroup("app_sg", { description: "App service" }),
      securityGroup("db_sg", { description: "Database" }),
    ],
    relationships: [
      ...(ir.relationships ?? []).filter((r) => r.type !== "connects_to"),
      securedBy("alb_secured", "web_alb", "alb_sg"),
      securedBy("svc_secured", "app_service", "app_sg"),
      securedBy("db_secured", "app_db", "db_sg"),
    ],
  };
}
