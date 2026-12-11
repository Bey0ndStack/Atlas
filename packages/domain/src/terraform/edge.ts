import type { Relationship, Resource } from "../ir/architecture-ir";
import { byText, networkRef, nameTag, ofKind, parentOf, ref, text, type ArchModel } from "./common";
import type { RenderedModule, TemplateModule } from "./module";
import { NETWORK_MODULE_INPUTS } from "./module";
import { alignedAttributes, block, file, hclList, hclString, type Attribute } from "./hcl";

/** Kinds this module has templates for. The catalog has no separate target group or listener kind: they are derived from the ALB. */
export const EDGE_KINDS = ["aws.security_group", "aws.alb"] as const;

/**
 * Relationships written by this module, always from an `aws.alb`:
 * `secured_by` (ALB to security group), `uses` (ALB to subnet) and `routes_to` (ALB to a compute target).
 */
export const EDGE_RELATIONSHIPS = ["secured_by", "uses", "routes_to"] as const;

/** A value counts as decided only in these states, the same set the generator gate uses. */
const USABLE_STATES = new Set(["specified", "approved", "inferred"]);

type Refusal = { resourceId: string; reason: string };

type PropertyRead =
  | { kind: "absent" }
  | { kind: "undecided"; state: string }
  | { kind: "set"; value: string; specified: boolean };

/** Reads an optional property without defaulting: absent, present but undecided, or decided. */
function readOptional(resource: Resource, key: string): PropertyRead {
  const tracked = resource.properties[key];
  if (!tracked) return { kind: "absent" };
  if (tracked.value === undefined || !USABLE_STATES.has(tracked.provenance.state))
    return { kind: "undecided", state: tracked.provenance.state };
  return { kind: "set", value: String(tracked.value), specified: tracked.provenance.state === "specified" };
}

// ── Security groups ───────────────────────────────────────────────────────────────────────────────

const OPEN_CIDRS = new Set(["0.0.0.0/0", "::/0"]);
/** AWS accepts only these characters in a security group description. */
const DESCRIPTION_PATTERN = /^[a-zA-Z0-9. _\-:/()#,@[\]+=&;{}!$*]{1,255}$/;

type Cidr = { value: string; family: "ipv4" | "ipv6" };
type PortRange = { from: number; to: number };

function parseCidr(raw: string): Cidr | undefined {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(raw);
  if (v4) {
    const octets = v4.slice(1, 5).map(Number);
    if (octets.every((o) => o <= 255) && Number(v4[5]) <= 32) return { value: raw, family: "ipv4" };
    return undefined;
  }
  const v6 = /^([0-9a-fA-F:]+)\/(\d{1,3})$/.exec(raw);
  if (v6 && v6[1]!.includes(":") && Number(v6[2]) <= 128) return { value: raw, family: "ipv6" };
  return undefined;
}

function parsePort(raw: string): PortRange | undefined {
  const single = /^(\d{1,5})$/.exec(raw);
  if (single) {
    const port = Number(single[1]);
    return port >= 1 && port <= 65535 ? { from: port, to: port } : undefined;
  }
  const range = /^(\d{1,5})-(\d{1,5})$/.exec(raw);
  if (range) {
    const from = Number(range[1]);
    const to = Number(range[2]);
    return from <= to && to <= 65535 ? { from, to } : undefined;
  }
  return undefined;
}

const isWebPort = (p: PortRange) => p.from === p.to && (p.from === 80 || p.from === 443);

/** Splits a comma-separated list. An empty item is an error, never skipped. */
function splitList(raw: string): string[] | undefined {
  const items = raw.split(",").map((s) => s.trim());
  return items.some((s) => s === "") ? undefined : items;
}

type SecurityGroupPlan = {
  cidrs: Cidr[];
  ports: PortRange[];
};

/** Validates one security group's ingress properties. Returns a plan, or the reasons it cannot be written. */
function planSecurityGroup(sg: Resource): { plan: SecurityGroupPlan } | { reasons: string[] } {
  const reasons: string[] = [];
  const description = text(sg, "description");
  if (!DESCRIPTION_PATTERN.test(description))
    reasons.push(
      "description must be 1 to 255 characters from the set AWS accepts for security group descriptions (letters, digits and . _-:/()#,@[]+=&;{}!$* and space)",
    );

  const cidrProp = readOptional(sg, "ingress_cidr_blocks");
  const portProp = readOptional(sg, "ingress_ports");
  for (const [key, prop] of [
    ["ingress_cidr_blocks", cidrProp],
    ["ingress_ports", portProp],
  ] as const)
    if (prop.kind === "undecided")
      reasons.push(`${key} has no decided value (state ${prop.state}); Atlas does not guess ingress`);

  if (cidrProp.kind === "undecided" || portProp.kind === "undecided") return { reasons };
  if (cidrProp.kind === "absent" && portProp.kind === "absent")
    return reasons.length ? { reasons } : { plan: { cidrs: [], ports: [] } };
  if (cidrProp.kind === "absent")
    reasons.push("ingress_ports is set but ingress_cidr_blocks is not; the source of the traffic is unknown");
  if (portProp.kind === "absent")
    reasons.push("ingress_cidr_blocks is set but ingress_ports is not; Atlas will not open every port");
  if (cidrProp.kind !== "set" || portProp.kind !== "set") return { reasons };

  const cidrItems = splitList(cidrProp.value);
  const portItems = splitList(portProp.value);
  if (!cidrItems) reasons.push("ingress_cidr_blocks contains an empty entry");
  if (!portItems) reasons.push("ingress_ports contains an empty entry");
  if (!cidrItems || !portItems) return { reasons };

  const cidrs: Cidr[] = [];
  for (const item of [...new Set(cidrItems)].sort(byText)) {
    const cidr = parseCidr(item);
    if (cidr) cidrs.push(cidr);
    else reasons.push(`ingress_cidr_blocks entry "${item}" is not a valid CIDR`);
  }
  const ports: PortRange[] = [];
  for (const item of [...new Set(portItems)]) {
    const port = parsePort(item);
    if (port) ports.push(port);
    else reasons.push(`ingress_ports entry "${item}" is not a port (1-65535) or a range such as 8000-8100`);
  }
  ports.sort((a, b) => a.from - b.from || a.to - b.to);
  if (reasons.length) return { reasons };

  const open = cidrs.filter((c) => OPEN_CIDRS.has(c.value));
  const nonWeb = ports.filter((p) => !isWebPort(p));
  if (open.length && nonWeb.length) {
    const shown = nonWeb.map((p) => (p.from === p.to ? String(p.from) : `${p.from}-${p.to}`)).join(", ");
    if (!(cidrProp.specified && portProp.specified))
      return {
        reasons: [
          `${open.map((c) => c.value).join(", ")} on non-HTTP(S) port(s) ${shown} is written only when both ingress_cidr_blocks and ingress_ports are explicitly specified by a person (state "specified"); they are not`,
        ],
      };
  }
  return { plan: { cidrs, ports } };
}

function ingressRuleBlock(name: string, sgId: string, source: Attribute, port: PortRange): string[] {
  return block(
    `resource "aws_vpc_security_group_ingress_rule" "${name}"`,
    alignedAttributes([
      ["security_group_id", ref("aws_security_group", sgId)],
      source,
      ["from_port", String(port.from)],
      ["to_port", String(port.to)],
      ["ip_protocol", hclString("tcp")],
      ["tags", nameTag(name)],
    ]),
  );
}

function egressRuleBlock(name: string, sgId: string, destinationSgId: string, port: number): string[] {
  return block(
    `resource "aws_vpc_security_group_egress_rule" "${name}"`,
    alignedAttributes([
      ["security_group_id", ref("aws_security_group", sgId)],
      ["referenced_security_group_id", ref("aws_security_group", destinationSgId)],
      ["from_port", String(port)],
      ["to_port", String(port)],
      ["ip_protocol", hclString("tcp")],
      ["tags", nameTag(name)],
    ]),
  );
}

// ── Application load balancers ────────────────────────────────────────────────────────────────────

/** Target type follows from the compute kind; a kind whose target type is ambiguous is refused, not guessed. */
const TARGET_TYPES: Record<string, string> = {
  "aws.ecs_service": "ip",
  "aws.autoscaling_group": "instance",
};

type TargetPlan = { rel: Relationship; target: Resource; port: number; targetType: string };

type AlbPlan = {
  alb: Resource;
  vpc: Resource;
  internal: boolean;
  securityGroupIds: string[];
  subnetIds: string[];
  targets: TargetPlan[];
  listener?: { port: number; protocol: "HTTP" };
};

const relsFrom = (model: ArchModel, from: string, type: string) =>
  model.relationships.filter((r) => r.type === type && r.from === from).sort((a, b) => byText(a.id, b.id));

function planAlb(model: ArchModel, alb: Resource): { plan: AlbPlan } | { reasons: string[] } {
  const reasons: string[] = [];
  const byId = new Map(model.resources.map((r) => [r.id, r]));
  const vpc = parentOf(model, alb, "aws.vpc");

  const scheme = text(alb, "scheme");
  if (scheme !== "internet-facing" && scheme !== "internal")
    reasons.push(`scheme "${scheme}" is not internet-facing or internal`);

  const securityGroupIds = [
    ...new Set(
      relsFrom(model, alb.id, "secured_by")
        .map((r) => r.to)
        .filter((id) => byId.get(id)?.kind === "aws.security_group"),
    ),
  ].sort(byText);
  if (!securityGroupIds.length)
    reasons.push(
      "no security group is attached (secured_by); Atlas will not fall back to the VPC default group",
    );

  const subnets = [
    ...new Set(
      relsFrom(model, alb.id, "uses")
        .map((r) => byId.get(r.to))
        .filter((r): r is Resource => r?.kind === "aws.subnet"),
    ),
  ].sort((a, b) => byText(a.id, b.id));
  for (const subnet of subnets) {
    if (subnet.parentId !== vpc.id)
      reasons.push(`subnet ${subnet.id} is in a different VPC than the load balancer`);
    if (scheme === "internet-facing" && text(subnet, "tier") !== "public")
      reasons.push(`internet-facing load balancer uses subnet ${subnet.id}, which is not public`);
  }
  if (new Set(subnets.map((s) => text(s, "availability_zone"))).size < 2)
    reasons.push("an application load balancer needs subnets in at least two availability zones (uses)");

  const targets: TargetPlan[] = [];
  const routes = relsFrom(model, alb.id, "routes_to");
  for (const rel of routes) {
    const target = byId.get(rel.to);
    const targetType = target ? TARGET_TYPES[target.kind] : undefined;
    if (!target || !targetType) {
      reasons.push(
        `routes_to ${rel.id} targets ${target?.kind ?? rel.to}, whose target group type cannot be determined from the architecture`,
      );
      continue;
    }
    if (target.parentId !== vpc.id)
      reasons.push(`routes_to ${rel.id}: ${target.id} is not in the load balancer's VPC`);
    if (!rel.port || rel.port.value === undefined || !USABLE_STATES.has(rel.port.provenance.state)) {
      reasons.push(`routes_to ${rel.id} has no decided port; a target group needs one`);
      continue;
    }
    const securedBy = relsFrom(model, target.id, "secured_by").filter(
      (r) => byId.get(r.to)?.kind === "aws.security_group",
    );
    if (!securedBy.length)
      reasons.push(
        `routes_to ${rel.id}: ${target.id} has no security group (secured_by), so the load balancer's access to it cannot be derived`,
      );
    targets.push({ rel, target, port: rel.port.value, targetType });
  }

  const protocol = readOptional(alb, "listener_protocol");
  let listener: AlbPlan["listener"];
  if (protocol.kind === "undecided")
    reasons.push(`listener_protocol has no decided value (state ${protocol.state})`);
  else if (protocol.kind === "absent") {
    if (routes.length)
      reasons.push("routes_to is specified but listener_protocol is not, so nothing would receive traffic");
  } else if (protocol.value === "HTTPS")
    reasons.push(
      "an HTTPS listener needs a certificate ARN and a TLS policy, and the architecture has no property for either",
    );
  else if (protocol.value !== "HTTP")
    reasons.push(`listener_protocol "${protocol.value}" is not HTTP or HTTPS`);
  else if (routes.length !== 1)
    reasons.push(
      routes.length === 0
        ? "listener_protocol is HTTP but there is no routes_to target for its default action"
        : "the listener's default action can forward to one target only, but several routes_to relationships exist; the architecture cannot express routing rules",
    );
  else listener = { port: 80, protocol: "HTTP" };

  if (reasons.length) return { reasons };
  return {
    plan: {
      alb,
      vpc,
      internal: scheme === "internal",
      securityGroupIds,
      subnetIds: subnets.map((s) => s.id),
      targets,
      listener,
    },
  };
}

function albBlocks(
  model: ArchModel,
  plan: AlbPlan,
): { lb: string[]; targetGroups: string[][]; listener: string[][]; rules: string[][] } {
  const { alb } = plan;
  const lb = block(
    `resource "aws_lb" "${alb.id}"`,
    alignedAttributes([
      ["load_balancer_type", hclString("application")],
      ["internal", String(plan.internal)],
      ["security_groups", hclList(plan.securityGroupIds.map((id) => ref("aws_security_group", id)))],
      ["subnets", hclList(plan.subnetIds.map((id) => networkRef("subnet_ids", id)))],
      ["tags", nameTag(alb.id)],
    ]),
  );
  const targetGroups = plan.targets.map(({ rel, port, targetType }) =>
    block(
      `resource "aws_lb_target_group" "${rel.id}"`,
      alignedAttributes([
        ["port", String(port)],
        ["protocol", hclString("HTTP")],
        ["target_type", hclString(targetType)],
        ["vpc_id", networkRef("vpc_ids", plan.vpc.id)],
        ["tags", nameTag(rel.id)],
      ]),
    ),
  );
  const listener: string[][] = [];
  if (plan.listener) {
    const only = plan.targets[0]!;
    listener.push(
      block(`resource "aws_lb_listener" "${alb.id}"`, [
        ...alignedAttributes([
          ["load_balancer_arn", ref("aws_lb", alb.id, "arn")],
          ["port", String(plan.listener.port)],
          ["protocol", hclString(plan.listener.protocol)],
        ]),
        "",
        ...block(
          "default_action",
          alignedAttributes([
            ["type", hclString("forward")],
            ["target_group_arn", ref("aws_lb_target_group", only.rel.id, "arn")],
          ]),
        ),
      ]),
    );
  }
  // Traffic the architecture draws: the load balancer's groups may reach the target's groups on the routed port.
  const rules: string[][] = [];
  for (const { rel, target, port } of plan.targets) {
    const targetGroupIds = [
      ...new Set(
        relsFrom(model, target.id, "secured_by")
          .map((r) => r.to)
          .filter((id) => model.resources.find((r) => r.id === id)?.kind === "aws.security_group"),
      ),
    ].sort(byText);
    for (const from of plan.securityGroupIds)
      for (const to of targetGroupIds) {
        const prefix = `${rel.id}-${from}-${to}`;
        rules.push(egressRuleBlock(`${prefix}-egress`, from, to, port));
        rules.push(
          ingressRuleBlock(
            `${prefix}-ingress`,
            to,
            ["referenced_security_group_id", ref("aws_security_group", from)],
            { from: port, to: port },
          ),
        );
      }
  }
  return { lb, targetGroups, listener, rules };
}

// ── Module ────────────────────────────────────────────────────────────────────────────────────────

/**
 * Security groups, application load balancers, and the target groups, listener and security group rules the
 * architecture implies. The catalog has no separate target group or listener resource, so they come from the ALB's
 * relationships: one target group per `routes_to`, one listener per ALB.
 */
export const edgeModule: TemplateModule = {
  name: "edge",
  kinds: EDGE_KINDS,
  relationships: EDGE_RELATIONSHIPS,
  // Security groups are this module's own output, so it must not consume them from the network module.
  inputs: NETWORK_MODULE_INPUTS.filter((i) => i.name !== "security_group_ids"),
  render(model: ArchModel): RenderedModule {
    const refusals: Refusal[] = [];
    const securityGroups: Resource[] = [];
    const sgBlocks: string[][] = [];
    const sgRuleBlocks: string[][] = [];

    for (const sg of ofKind(model, "aws.security_group")) {
      const planned = planSecurityGroup(sg);
      if ("reasons" in planned) {
        for (const reason of planned.reasons) refusals.push({ resourceId: sg.id, reason });
        continue;
      }
      const vpc = parentOf(model, sg, "aws.vpc");
      securityGroups.push(sg);
      sgBlocks.push(
        block(
          `resource "aws_security_group" "${sg.id}"`,
          alignedAttributes([
            ["description", hclString(text(sg, "description"))],
            ["vpc_id", networkRef("vpc_ids", vpc.id)],
            ["tags", nameTag(sg.id)],
          ]),
        ),
      );
      let index = 0;
      for (const cidr of planned.plan.cidrs)
        for (const port of planned.plan.ports)
          sgRuleBlocks.push(
            ingressRuleBlock(
              `${sg.id}_in_${index++}`,
              sg.id,
              [cidr.family === "ipv4" ? "cidr_ipv4" : "cidr_ipv6", hclString(cidr.value)],
              port,
            ),
          );
    }

    const albs: Resource[] = [];
    const lbBlocks: string[][] = [];
    const targetGroupBlocks: string[][] = [];
    const listenerBlocks: string[][] = [];
    const derivedRuleBlocks: string[][] = [];
    const targetGroups: Attribute[] = [];

    const refusedSecurityGroups = new Set(refusals.map((r) => r.resourceId));
    for (const alb of ofKind(model, "aws.alb")) {
      const planned = planAlb(model, alb);
      const reasons = "reasons" in planned ? [...planned.reasons] : [];
      if ("plan" in planned) {
        const missing = planned.plan.securityGroupIds.filter((id) => refusedSecurityGroups.has(id));
        for (const id of missing) reasons.push(`its security group ${id} is refused`);
      }
      if (reasons.length || !("plan" in planned)) {
        for (const reason of reasons) refusals.push({ resourceId: alb.id, reason });
        continue;
      }
      albs.push(alb);
      const rendered = albBlocks(model, planned.plan);
      lbBlocks.push(rendered.lb);
      targetGroupBlocks.push(...rendered.targetGroups);
      listenerBlocks.push(...rendered.listener);
      derivedRuleBlocks.push(...rendered.rules);
      for (const t of planned.plan.targets)
        targetGroups.push([t.rel.id, ref("aws_lb_target_group", t.rel.id, "arn")]);
    }

    const entries = (resources: Resource[], type: string, attribute: string): Attribute[] =>
      resources.map((r): Attribute => [r.id, ref(type, r.id, attribute)]);

    return {
      main: file([
        ...sgBlocks,
        ...sgRuleBlocks,
        ...lbBlocks,
        ...targetGroupBlocks,
        ...listenerBlocks,
        ...derivedRuleBlocks,
      ]),
      outputs: [
        {
          name: "security_group_ids",
          description: "Security group ids by Atlas resource id.",
          entries: entries(securityGroups, "aws_security_group", "id"),
        },
        {
          name: "alb_arns",
          description: "Application load balancer ARNs by Atlas resource id.",
          entries: entries(albs, "aws_lb", "arn"),
        },
        {
          name: "alb_dns_names",
          description: "Application load balancer DNS names by Atlas resource id.",
          entries: entries(albs, "aws_lb", "dns_name"),
        },
        {
          name: "target_group_arns",
          description: "Target group ARNs by the Atlas relationship id of the routes_to that created them.",
          entries: targetGroups,
        },
      ],
      assumptions: [
        "Security group ports are TCP; the architecture does not record a protocol. Each ingress CIDR is combined with each ingress port.",
        "A security group gets no egress rules except those drawn by a `routes_to` relationship (load balancer to target, on the routed port). The AWS provider removes AWS's default allow-all egress rule when it creates a group, so nothing else is allowed outbound.",
        "Open sources (`0.0.0.0/0`, `::/0`) are written for ports 80 and 443 freely, and for any other port only when the person specified both the source and the ports.",
        "Each `routes_to` from a load balancer becomes one target group and one pair of security group rules (load balancer group egress, target group ingress). Target groups are created empty; the compute module registers its targets.",
        "Target groups use HTTP to reach their targets, because the architecture has no property for backend TLS. Health checks use the AWS provider defaults.",
        "A load balancer with listener_protocol HTTP gets one listener on port 80 forwarding to its single `routes_to` target. HTTPS listeners are refused because the architecture has no certificate.",
      ],
      refusals,
    };
  },
};
