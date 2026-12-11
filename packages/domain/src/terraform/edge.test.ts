import { describe, expect, it } from "vitest";
import type { Relationship, Resource } from "../ir/architecture-ir";
import type { Provenance } from "../ir/provenance";
import type { ArchModel } from "./common";
import { edgeModule } from "./edge";

const prov = (state: Provenance["state"] = "specified"): Provenance => ({
  state,
  source: { kind: "user" },
  evidence: [],
  revision: 1,
  ...(state === "approved" ? { decidedBy: "u", decidedAt: "2026-01-01T00:00:00.000Z" } : {}),
  ...(state === "inferred" ? { rationale: "because" } : {}),
});
type Props = Record<string, string | number | boolean | [string | number | boolean, Provenance["state"]]>;
const props = (p: Props): Resource["properties"] =>
  Object.fromEntries(
    Object.entries(p).map(([k, v]) => [
      k,
      Array.isArray(v) ? { value: v[0], provenance: prov(v[1]) } : { value: v, provenance: prov() },
    ]),
  );
const res = (id: string, kind: string, p: Props = {}, parentId?: string): Resource =>
  ({ id, kind, name: id, parentId, properties: props(p), provenance: prov() }) as Resource;
const rel = (id: string, type: string, from: string, to: string, port?: number): Relationship =>
  ({
    id,
    type,
    from,
    to,
    ...(port === undefined ? {} : { port: { value: port, provenance: prov() } }),
    provenance: prov(),
  }) as Relationship;

/** Own fixture: one VPC, two public subnets, a web ALB routing to one Fargate service, plus its two groups. */
function fixture(): ArchModel {
  return {
    resources: [
      res("main_vpc", "aws.vpc", { cidr_block: "10.0.0.0/16" }),
      res("pub_a", "aws.subnet", { availability_zone: "eu-west-1a", tier: "public" }, "main_vpc"),
      res("pub_b", "aws.subnet", { availability_zone: "eu-west-1b", tier: "public" }, "main_vpc"),
      res(
        "alb_sg",
        "aws.security_group",
        { description: "Public web traffic", ingress_cidr_blocks: "0.0.0.0/0", ingress_ports: "443,80" },
        "main_vpc",
      ),
      res("svc_sg", "aws.security_group", { description: "Service" }, "main_vpc"),
      res("web_alb", "aws.alb", { scheme: "internet-facing", listener_protocol: "HTTP" }, "main_vpc"),
      res("web_svc", "aws.ecs_service", { launch_type: "FARGATE", desired_count: 2 }, "main_vpc"),
    ],
    relationships: [
      rel("alb_secured", "secured_by", "web_alb", "alb_sg"),
      rel("svc_secured", "secured_by", "web_svc", "svc_sg"),
      rel("alb_pub_a", "uses", "web_alb", "pub_a"),
      rel("alb_pub_b", "uses", "web_alb", "pub_b"),
      rel("alb_to_svc", "routes_to", "web_alb", "web_svc", 8080),
    ],
  };
}

const render = (model: ArchModel) => edgeModule.render(model);
const reasons = (model: ArchModel) => render(model).refusals.map((r) => `${r.resourceId}: ${r.reason}`);
const withProps = (model: ArchModel, id: string, p: Props): ArchModel => ({
  ...model,
  resources: model.resources.map((r) =>
    r.id === id ? { ...r, properties: { ...r.properties, ...props(p) } } : r,
  ),
});
const without = (model: ArchModel, id: string, key: string): ArchModel => ({
  ...model,
  resources: model.resources.map((r) => {
    if (r.id !== id) return r;
    const { [key]: _removed, ...rest } = r.properties;
    return { ...r, properties: rest };
  }),
});
const sgModel = (p: Props): ArchModel => ({
  resources: [
    res("main_vpc", "aws.vpc", { cidr_block: "10.0.0.0/16" }),
    res("g", "aws.security_group", { description: "A group", ...p }, "main_vpc"),
  ],
  relationships: [],
});

describe("edge module: contract", () => {
  it("declares its kinds, relationships and network inputs without consuming its own security groups", () => {
    expect(edgeModule.name).toBe("edge");
    expect([...edgeModule.kinds]).toEqual(["aws.security_group", "aws.alb"]);
    expect([...edgeModule.relationships]).toEqual(["secured_by", "uses", "routes_to"]);
    expect(edgeModule.inputs.map((i) => i.name)).toEqual(["vpc_ids", "subnet_ids"]);
  });

  it("exposes security_group_ids and the load balancer maps, keyed by Atlas id", () => {
    const out = render(fixture());
    expect(out.refusals).toEqual([]);
    const outputs = Object.fromEntries(out.outputs.map((o) => [o.name, o.entries]));
    expect(outputs.security_group_ids).toEqual([
      ["alb_sg", "aws_security_group.alb_sg.id"],
      ["svc_sg", "aws_security_group.svc_sg.id"],
    ]);
    expect(outputs.alb_arns).toEqual([["web_alb", "aws_lb.web_alb.arn"]]);
    expect(outputs.alb_dns_names).toEqual([["web_alb", "aws_lb.web_alb.dns_name"]]);
    expect(outputs.target_group_arns).toEqual([["alb_to_svc", "aws_lb_target_group.alb_to_svc.arn"]]);
  });
});

describe("edge module: output", () => {
  it("writes exactly the reviewed Terraform for the fixture", () => {
    expect(render(fixture()).main).toBe(`resource "aws_security_group" "alb_sg" {
  description = "Public web traffic"
  vpc_id      = var.vpc_ids["main_vpc"]
  tags        = { Name = "\${var.name_prefix}-alb_sg" }
}

resource "aws_security_group" "svc_sg" {
  description = "Service"
  vpc_id      = var.vpc_ids["main_vpc"]
  tags        = { Name = "\${var.name_prefix}-svc_sg" }
}

resource "aws_vpc_security_group_ingress_rule" "alb_sg_in_0" {
  security_group_id = aws_security_group.alb_sg.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
  tags              = { Name = "\${var.name_prefix}-alb_sg_in_0" }
}

resource "aws_vpc_security_group_ingress_rule" "alb_sg_in_1" {
  security_group_id = aws_security_group.alb_sg.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
  tags              = { Name = "\${var.name_prefix}-alb_sg_in_1" }
}

resource "aws_lb" "web_alb" {
  load_balancer_type = "application"
  internal           = false
  security_groups    = [aws_security_group.alb_sg.id]
  subnets            = [var.subnet_ids["pub_a"], var.subnet_ids["pub_b"]]
  tags               = { Name = "\${var.name_prefix}-web_alb" }
}

resource "aws_lb_target_group" "alb_to_svc" {
  port        = 8080
  protocol    = "HTTP"
  target_type = "ip"
  vpc_id      = var.vpc_ids["main_vpc"]
  tags        = { Name = "\${var.name_prefix}-alb_to_svc" }
}

resource "aws_lb_listener" "web_alb" {
  load_balancer_arn = aws_lb.web_alb.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.alb_to_svc.arn
  }
}

resource "aws_vpc_security_group_egress_rule" "alb_to_svc-alb_sg-svc_sg-egress" {
  security_group_id            = aws_security_group.alb_sg.id
  referenced_security_group_id = aws_security_group.svc_sg.id
  from_port                    = 8080
  to_port                      = 8080
  ip_protocol                  = "tcp"
  tags                         = { Name = "\${var.name_prefix}-alb_to_svc-alb_sg-svc_sg-egress" }
}

resource "aws_vpc_security_group_ingress_rule" "alb_to_svc-alb_sg-svc_sg-ingress" {
  security_group_id            = aws_security_group.svc_sg.id
  referenced_security_group_id = aws_security_group.alb_sg.id
  from_port                    = 8080
  to_port                      = 8080
  ip_protocol                  = "tcp"
  tags                         = { Name = "\${var.name_prefix}-alb_to_svc-alb_sg-svc_sg-ingress" }
}
`);
  });

  it("is byte-stable under resource and relationship reordering", () => {
    const model = fixture();
    const shuffled = {
      resources: [...model.resources].reverse(),
      relationships: [...model.relationships].reverse(),
    };
    expect(render(shuffled)).toEqual(render(model));
    expect(render(model)).toEqual(render(fixture()));
  });

  it("derives ingress only from specified properties: a group with none has no rules and no egress", () => {
    const out = render(sgModel({}));
    expect(out.refusals).toEqual([]);
    expect(out.main).not.toContain("_rule");
    expect(out.main).not.toContain("egress");
  });

  it("writes IPv6 sources and port ranges, and escapes hostile description text", () => {
    const out = render(sgModel({ ingress_cidr_blocks: "2001:db8::/32", ingress_ports: "8000-8100" }));
    expect(out.refusals).toEqual([]);
    expect(out.main).toContain('cidr_ipv6         = "2001:db8::/32"');
    expect(out.main).toContain("from_port         = 8000");
    expect(out.main).toContain("to_port           = 8100");
    // `$` and `{` are legal in descriptions; interpolation must still come out escaped.
    const hostile = render(sgModel({ description: "x ${file(1)}" }));
    expect(hostile.main).toContain("$${file(1)}");
  });

  it("writes an internal load balancer without a public-subnet requirement", () => {
    let model = withProps(fixture(), "web_alb", { scheme: "internal" });
    model = withProps(model, "pub_a", { tier: "private" });
    const out = render(model);
    expect(out.refusals).toEqual([]);
    expect(out.main).toContain("internal           = true");
  });

  it("creates a load balancer without a listener when none is specified and nothing is routed", () => {
    let model = without(fixture(), "web_alb", "listener_protocol");
    model = { ...model, relationships: model.relationships.filter((r) => r.type !== "routes_to") };
    const out = render(model);
    expect(out.refusals).toEqual([]);
    expect(out.main).toContain('resource "aws_lb" "web_alb"');
    expect(out.main).not.toContain("aws_lb_listener");
    expect(out.main).not.toContain("aws_lb_target_group");
  });
});

describe("edge module: refusals", () => {
  it("refuses 0.0.0.0/0 on a non-HTTP(S) port when it is not explicitly specified", () => {
    for (const state of ["inferred", "approved"] as const) {
      const out = render(
        sgModel({ ingress_cidr_blocks: ["0.0.0.0/0", state], ingress_ports: ["443,22", "specified"] }),
      );
      expect(out.refusals).toHaveLength(1);
      expect(out.refusals[0]!.reason).toContain("22");
      expect(out.main).toBe("\n");
    }
    expect(
      reasons(sgModel({ ingress_cidr_blocks: "::/0", ingress_ports: ["5432", "inferred"] })),
    ).toHaveLength(1);
  });

  it("refuses a range that covers more than HTTP(S), even one containing 443", () => {
    expect(
      reasons(sgModel({ ingress_cidr_blocks: ["0.0.0.0/0", "inferred"], ingress_ports: "0-65535" })),
    ).toHaveLength(1);
    expect(
      reasons(sgModel({ ingress_cidr_blocks: ["0.0.0.0/0", "inferred"], ingress_ports: "443-444" })),
    ).toHaveLength(1);
  });

  it("writes 0.0.0.0/0 on a non-HTTP(S) port only when both properties are explicitly specified", () => {
    const out = render(sgModel({ ingress_cidr_blocks: "0.0.0.0/0", ingress_ports: "22" }));
    expect(out.refusals).toEqual([]);
    expect(out.main).toContain("from_port         = 22");
  });

  it("allows open sources on 80 and 443 even when inferred, and non-open sources on any port", () => {
    expect(
      render(
        sgModel({ ingress_cidr_blocks: ["0.0.0.0/0", "inferred"], ingress_ports: ["80,443", "inferred"] }),
      ).refusals,
    ).toEqual([]);
    expect(
      render(sgModel({ ingress_cidr_blocks: ["10.0.0.0/8", "inferred"], ingress_ports: ["22", "inferred"] }))
        .refusals,
    ).toEqual([]);
  });

  it("refuses half-specified, undecided and malformed ingress instead of defaulting", () => {
    expect(reasons(sgModel({ ingress_cidr_blocks: "10.0.0.0/8" }))[0]).toContain("will not open every port");
    expect(reasons(sgModel({ ingress_ports: "443" }))[0]).toContain("source of the traffic is unknown");
    expect(
      reasons(sgModel({ ingress_cidr_blocks: ["10.0.0.0/8", "proposed"], ingress_ports: "443" }))[0],
    ).toContain("no decided value");
    expect(reasons(sgModel({ ingress_cidr_blocks: "10.0.0.0/33", ingress_ports: "443" }))[0]).toContain(
      "not a valid CIDR",
    );
    expect(reasons(sgModel({ ingress_cidr_blocks: "300.0.0.0/8", ingress_ports: "443" }))[0]).toContain(
      "not a valid CIDR",
    );
    expect(reasons(sgModel({ ingress_cidr_blocks: "10.0.0.0/8", ingress_ports: "0" }))[0]).toContain(
      "not a port",
    );
    expect(reasons(sgModel({ ingress_cidr_blocks: "10.0.0.0/8", ingress_ports: "70000" }))[0]).toContain(
      "not a port",
    );
    expect(reasons(sgModel({ ingress_cidr_blocks: "10.0.0.0/8", ingress_ports: "9-8" }))[0]).toContain(
      "not a port",
    );
    expect(reasons(sgModel({ ingress_cidr_blocks: "10.0.0.0/8", ingress_ports: "443," }))[0]).toContain(
      "empty entry",
    );
    expect(reasons(sgModel({ description: 'bad "quote"' }))[0]).toContain("description");
  });

  it("refuses a load balancer with no security group instead of using the VPC default", () => {
    const model = fixture();
    const out = reasons({
      ...model,
      relationships: model.relationships.filter((r) => r.id !== "alb_secured"),
    });
    expect(out.join("\n")).toContain("web_alb: no security group");
  });

  it("refuses fewer than two availability zones, a private subnet for an internet-facing ALB, and a foreign VPC", () => {
    const model = fixture();
    const oneSubnet = { ...model, relationships: model.relationships.filter((r) => r.id !== "alb_pub_b") };
    expect(reasons(oneSubnet).join("\n")).toContain("at least two availability zones");
    expect(reasons(withProps(model, "pub_a", { tier: "private" })).join("\n")).toContain(
      "pub_a, which is not public",
    );
    const sameAz = withProps(model, "pub_b", { availability_zone: "eu-west-1a" });
    expect(reasons(sameAz).join("\n")).toContain("at least two availability zones");
    const foreign = {
      ...model,
      resources: model.resources.map((r) => (r.id === "pub_b" ? { ...r, parentId: "other_vpc" } : r)),
    };
    expect(reasons(foreign).join("\n")).toContain("pub_b is in a different VPC");
  });

  it("refuses an HTTPS listener, because there is no certificate to write", () => {
    expect(reasons(withProps(fixture(), "web_alb", { listener_protocol: "HTTPS" })).join("\n")).toContain(
      "certificate",
    );
  });

  it("refuses a missing or undecided listener_protocol when traffic is routed", () => {
    expect(reasons(without(fixture(), "web_alb", "listener_protocol")).join("\n")).toContain(
      "nothing would receive traffic",
    );
    expect(
      reasons(withProps(fixture(), "web_alb", { listener_protocol: ["HTTP", "proposed"] })).join("\n"),
    ).toContain("no decided value");
  });

  it("refuses a routes_to without a decided port, with several targets, or to a kind whose target type is ambiguous", () => {
    const model = fixture();
    const noPort = {
      ...model,
      relationships: model.relationships.map((r) => (r.id === "alb_to_svc" ? { ...r, port: undefined } : r)),
    };
    expect(reasons(noPort).join("\n")).toContain("no decided port");
    const proposedPort = {
      ...model,
      relationships: model.relationships.map((r) =>
        r.id === "alb_to_svc" ? { ...r, port: { value: 8080, provenance: prov("proposed") } } : r,
      ),
    };
    expect(reasons(proposedPort).join("\n")).toContain("no decided port");

    const two = {
      resources: [...model.resources, res("api_svc", "aws.ecs_service", {}, "main_vpc")],
      relationships: [
        ...model.relationships,
        rel("svc2_secured", "secured_by", "api_svc", "svc_sg"),
        rel("alb_to_api", "routes_to", "web_alb", "api_svc", 9090),
      ],
    };
    expect(reasons(two).join("\n")).toContain("forward to one target only");

    const eks = {
      resources: [...model.resources, res("nodes", "aws.eks_node_group", {}, "main_vpc")],
      relationships: model.relationships.map((r) => (r.id === "alb_to_svc" ? { ...r, to: "nodes" } : r)),
    };
    expect(reasons(eks).join("\n")).toContain("target group type cannot be determined");
  });

  it("refuses a routed target that has no security group", () => {
    const model = fixture();
    const out = reasons({
      ...model,
      relationships: model.relationships.filter((r) => r.id !== "svc_secured"),
    });
    expect(out.join("\n")).toContain("web_svc has no security group");
  });

  it("refuses the ALB, and omits it from the outputs, when its security group is refused", () => {
    const out = render(withProps(fixture(), "alb_sg", { ingress_ports: ["22", "inferred"] }));
    expect(out.refusals.map((r) => r.resourceId).sort()).toEqual(["alb_sg", "web_alb"]);
    const outputs = Object.fromEntries(out.outputs.map((o) => [o.name, o.entries]));
    expect(outputs.security_group_ids).toEqual([["svc_sg", "aws_security_group.svc_sg.id"]]);
    expect(outputs.alb_arns).toEqual([]);
    expect(out.main).not.toContain("aws_lb");
  });
});
