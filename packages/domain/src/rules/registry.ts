import type { Resource } from "../ir/architecture-ir";
import { CATALOG, type ResourceKind } from "../ir/catalog";
import {
  describe,
  list,
  ofKind,
  related,
  relatedTo,
  subnetsOf,
  val,
  zonesOf,
  type RuleContext,
  type RuleDefinition,
  type RuleHit,
  type RuleReference,
} from "./types";

/**
 * The Atlas rule registry (M5, ADR-0015). Every deterministic validation rule is defined here with stable
 * metadata. Rules never change the architecture; they only report. An AI model can explain a finding but can
 * never pass, fail or override a rule.
 *
 * Reference URLs point at the publishers' documentation. They were written from the publishers' documentation
 * structure and are link-checked by `npm run rules:check-links` where the network allows (docs.aws.amazon.com is
 * not reachable from the build sandbox).
 */
const AWS = (title: string, url: string): RuleReference => ({ title, url, publisher: "AWS" });
const TF = (resource: string): RuleReference => ({
  title: `Terraform AWS provider: aws_${resource}`,
  url: `https://registry.terraform.io/providers/hashicorp/aws/latest/docs/resources/${resource}`,
  publisher: "HashiCorp",
});
const IR_DOC: RuleReference = {
  title: "Atlas Architecture IR",
  url: "/docs/ARCHITECTURE_IR.md",
  publisher: "Atlas",
};

const WA_SEC = AWS(
  "AWS Well-Architected Framework: Security pillar",
  "https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/welcome.html",
);
const WA_REL = AWS(
  "AWS Well-Architected Framework: Reliability pillar",
  "https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html",
);
const VPC_RT = AWS(
  "Amazon VPC: route tables",
  "https://docs.aws.amazon.com/vpc/latest/userguide/VPC_Route_Tables.html",
);
const VPC_SUBNETS = AWS(
  "Amazon VPC: subnets",
  "https://docs.aws.amazon.com/vpc/latest/userguide/configure-subnets.html",
);

const structural = (
  id: string,
  name: string,
  description: string,
  extra: Partial<RuleDefinition> = {},
): RuleDefinition => ({
  id,
  name,
  version: 1,
  category: "structure",
  description,
  severity: "high",
  resourceKinds: "all",
  requiredEvidence: "The resource, relationship or property that breaks the IR contract.",
  remediation: "Fix the architecture so it matches the Architecture IR contract.",
  blocking: true,
  overridable: false,
  references: [IR_DOC],
  canDisable: false,
  knowledgeQuery: name,
  evaluate: (ctx) =>
    ctx
      .structural()
      .filter((f) => f.ruleId === id)
      .map((f) => ({ ...f, subject: f.id.slice(id.length + 1) })),
  ...extra,
});

const COMPUTE: ResourceKind[] = [
  "aws.ecs_service",
  "aws.autoscaling_group",
  "aws.eks_node_group",
  "aws.eks_cluster",
];
const sensitive = (ctx: RuleContext) =>
  ctx.facts.classification === "confidential" || ctx.facts.classification === "regulated";
const highAvailability = (ctx: RuleContext) =>
  ctx.facts.availability === "high" || ctx.facts.availability === "mission_critical";
const tierOf = (s: Resource) => val(s, "tier") as string | undefined;

function routesViaKind(
  ctx: RuleContext,
  subnet: Resource,
  kind: ResourceKind,
): { tables: Resource[]; via: Resource[] } {
  const tables = relatedTo(ctx, subnet.id, "associated_with", "aws.route_table");
  const via = tables.flatMap((t) => related(ctx, t.id, "routes_via", kind));
  return { tables, via };
}

const OPEN_CIDRS = ["0.0.0.0/0", "::/0"];
const WEB_PORTS = new Set(["80", "443"]);

export const RULES: RuleDefinition[] = [
  // ── Structure and provenance (existing rules, unchanged behaviour) ─────────
  structural("ARCH-000", "Schema conformance", "The document matches the published Architecture IR schema.", {
    severity: "critical",
    evaluate: () => [], // evaluated before any other rule; see validateArchitecture
  }),
  structural("ARCH-001", "Unique resource ids", "Every resource id is unique; ids become Terraform names.", {
    severity: "critical",
  }),
  structural(
    "ARCH-002",
    "Relationships reference existing resources",
    "Both ends of every relationship exist.",
    { severity: "critical" },
  ),
  structural(
    "ARCH-003",
    "Allowed relationship types",
    "Each relationship type is allowed between its resource kinds by the catalog.",
  ),
  structural(
    "ARCH-004",
    "Valid placement",
    "Resources sit inside a parent the catalog allows (e.g. subnets inside a VPC).",
  ),
  structural("ARCH-005", "No cycles", "Containment and depends_on form no cycles.", { severity: "critical" }),
  structural(
    "ARCH-006",
    "Required properties resolved",
    "Every required property has a value; Atlas never invents one.",
    {
      category: "provenance",
      severity: "medium",
      remediation: "Specify the value. Atlas will not fill it with a default.",
    },
  ),
  structural(
    "ARCH-007",
    "Catalog properties only",
    "Only properties defined in the resource catalog are allowed.",
  ),
  structural(
    "ARCH-008",
    "High-impact values decided by a person",
    "Security-, cost- or availability-relevant values proposed or inferred by Atlas need explicit approval.",
    {
      category: "provenance",
      severity: "medium",
      remediation: "Approve or change the value.",
    },
  ),
  structural("ARCH-009", "Property value types", "Property values match the catalog type or enum."),
  structural(
    "ARCH-010",
    "Imported items reviewed",
    "Resources, connections and notes mapped from an imported diagram are reviewed before approval.",
    {
      category: "provenance",
      severity: "medium",
      remediation: "Approve the mapping or change it; acknowledge or remove import notes.",
    },
  ),
  structural(
    "SEC-001",
    "Database not reachable from the internet",
    "Databases are neither publicly accessible nor placed in public subnets.",
    {
      category: "security",
      resourceKinds: ["aws.rds_postgres"],
      requiredEvidence:
        "publicly_accessible = true, or a placement in a public subnet. Blocking unless a person explicitly approved publicly_accessible = true; it is then reported as a non-blocking warning.",
      remediation: "Set publicly_accessible = false and place the database in private subnets.",
      references: [
        AWS(
          "Amazon RDS: working with a DB instance in a VPC",
          "https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_VPC.WorkingWithRDSInstanceinaVPC.html",
        ),
        TF("db_instance"),
      ],
      knowledgeQuery: "RDS DB instance publicly accessible private subnet",
    },
  ),

  // ── Security ──────────────────────────────────────────────────────────────
  {
    id: "SEC-002",
    name: "Storage buckets block public access",
    version: 1,
    category: "security",
    description: "S3 buckets keep all four Block Public Access settings on unless public access is intended.",
    severity: "high",
    resourceKinds: ["aws.s3_bucket"],
    requiredEvidence: "block_public_access = false on the bucket.",
    remediation:
      "Set block_public_access = true; serve public content through CloudFront or the application instead.",
    blocking: true,
    overridable: true,
    references: [
      AWS(
        "Amazon S3: Block Public Access",
        "https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html",
      ),
      TF("s3_bucket_public_access_block"),
    ],
    canDisable: true,
    knowledgeQuery: "S3 bucket block public access settings",
    evaluate: (ctx) =>
      ofKind(ctx, "aws.s3_bucket")
        .filter((b) => val(b, "block_public_access") === false)
        .map((b) => ({
          subject: b.id,
          resourceIds: [b.id],
          message: `S3 bucket ${describe(b)} allows public access`,
          evidence: `block_public_access = false${sensitive(ctx) ? `; data classification is ${ctx.facts.classification}` : ""}.`,
          severity: sensitive(ctx) ? "critical" : "high",
          overridable: !sensitive(ctx),
        })),
  },
  {
    id: "SEC-003",
    name: "No unrestricted inbound access",
    version: 1,
    category: "security",
    description:
      "Security groups do not accept traffic from anywhere (0.0.0.0/0, ::/0) except HTTP(S) to an internet-facing load balancer.",
    severity: "high",
    resourceKinds: ["aws.security_group"],
    requiredEvidence: "An open source CIDR, the ports it opens and the resources the group protects.",
    remediation:
      "Restrict the source to the load balancer's security group or known CIDRs, and open only the ports the service needs.",
    blocking: true,
    overridable: true,
    references: [
      AWS(
        "Amazon VPC: security groups",
        "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html",
      ),
      TF("security_group"),
      WA_SEC,
    ],
    canDisable: true,
    knowledgeQuery: "security group ingress 0.0.0.0/0 restrict inbound",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const sg of ofKind(ctx, "aws.security_group")) {
        const cidrs = list(val(sg, "ingress_cidr_blocks"));
        const open = cidrs.filter((c) => OPEN_CIDRS.includes(c));
        if (!open.length) continue;
        const ports = list(val(sg, "ingress_ports"));
        const protects = relatedTo(ctx, sg.id, "secured_by");
        const onlyPublicAlbs =
          protects.length > 0 &&
          protects.every((r) => r.kind === "aws.alb" && val(r, "scheme") === "internet-facing") &&
          ctx.facts.exposure !== "internal_only";
        if (!ports.length) {
          hits.push({
            subject: sg.id,
            resourceIds: [sg.id, ...protects.map((r) => r.id)],
            message: `Security group ${describe(sg)} is open to ${open.join(", ")} on unspecified ports`,
            evidence: `ingress_cidr_blocks = ${cidrs.join(", ")}; ingress_ports not set.`,
            severity: "medium",
            assessment: "insufficient_information",
            blocking: false,
            remediation: "Specify ingress_ports so Atlas can check the exposure.",
          });
          continue;
        }
        const webOnly = ports.every((p) => WEB_PORTS.has(p));
        if (onlyPublicAlbs && webOnly) continue;
        const admin = ports.some((p) => p === "22" || p === "3389" || p.includes("-"));
        hits.push({
          subject: sg.id,
          resourceIds: [sg.id, ...protects.map((r) => r.id)],
          message: `Security group ${describe(sg)} allows inbound ${ports.join(", ")} from ${open.join(", ")}`,
          evidence: `ingress_cidr_blocks = ${cidrs.join(", ")}; ingress_ports = ${ports.join(", ")}; protects ${protects.map((r) => r.id).join(", ") || "nothing yet"}.`,
          severity: admin ? "critical" : "high",
          overridable: !admin,
        });
      }
      return hits;
    },
  },
  {
    id: "SEC-004",
    name: "Least-privilege IAM",
    version: 1,
    category: "security",
    description: "IAM roles do not grant wildcard actions or administrator-level managed policies.",
    severity: "high",
    resourceKinds: ["aws.iam_role"],
    requiredEvidence: "The wildcard action or the attached administrator policy.",
    remediation: "Grant only the specific actions the workload uses, scoped to specific resources.",
    blocking: true,
    overridable: true,
    references: [
      AWS(
        "IAM: security best practices (least privilege)",
        "https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html",
      ),
      TF("iam_role"),
      WA_SEC,
    ],
    canDisable: true,
    knowledgeQuery: "IAM least privilege wildcard actions policy",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const role of ofKind(ctx, "aws.iam_role")) {
        const wild = list(val(role, "policy_actions")).filter((a) => a === "*" || /^[a-z0-9-]+:\*$/i.test(a));
        const admin = list(val(role, "managed_policy_arns")).filter((a) =>
          /(AdministratorAccess|PowerUserAccess|IAMFullAccess)$/.test(a),
        );
        if (admin.length)
          hits.push({
            subject: `${role.id}:managed`,
            resourceIds: [role.id],
            message: `IAM role ${describe(role)} has an administrator-level policy`,
            evidence: `managed_policy_arns includes ${admin.join(", ")}.`,
            severity: "critical",
            overridable: false,
          });
        if (wild.length)
          hits.push({
            subject: `${role.id}:actions`,
            resourceIds: [role.id],
            message: `IAM role ${describe(role)} grants wildcard actions`,
            evidence: `policy_actions includes ${wild.join(", ")}.`,
          });
      }
      return hits;
    },
  },
  {
    id: "SEC-005",
    name: "Encryption at rest",
    version: 1,
    category: "security",
    description:
      "Databases are encrypted at rest; confidential or regulated data uses customer-managed keys where available.",
    severity: "high",
    resourceKinds: ["aws.rds_postgres", "aws.s3_bucket"],
    requiredEvidence: "storage_encrypted = false, or SSE-S3 used for confidential/regulated data.",
    remediation:
      "Enable storage encryption (it cannot be added to an existing RDS instance later without a snapshot restore).",
    blocking: true,
    overridable: true,
    references: [
      AWS(
        "Amazon RDS: encrypting resources",
        "https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.Encryption.html",
      ),
      AWS(
        "Amazon S3: server-side encryption with AWS KMS",
        "https://docs.aws.amazon.com/AmazonS3/latest/userguide/UsingKMSEncryption.html",
      ),
      TF("db_instance"),
    ],
    canDisable: true,
    knowledgeQuery: "RDS storage encrypted KMS encryption at rest",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const db of ofKind(ctx, "aws.rds_postgres"))
        if (val(db, "storage_encrypted") === false)
          hits.push({
            subject: db.id,
            resourceIds: [db.id],
            message: `Database ${describe(db)} is not encrypted at rest`,
            evidence: `storage_encrypted = false${sensitive(ctx) ? `; data classification is ${ctx.facts.classification}` : ""}.`,
            severity: sensitive(ctx) ? "critical" : "high",
            overridable: !sensitive(ctx),
          });
      if (sensitive(ctx))
        for (const b of ofKind(ctx, "aws.s3_bucket"))
          if (val(b, "encryption") === "SSE-S3")
            hits.push({
              subject: b.id,
              resourceIds: [b.id],
              message: `Bucket ${describe(b)} uses S3-managed keys for ${ctx.facts.classification} data`,
              evidence: `encryption = SSE-S3; data classification is ${ctx.facts.classification}.`,
              severity: "medium",
              assessment: "recommendation",
              blocking: false,
              remediation: "Use SSE-KMS so key usage is auditable and access can be revoked.",
            });
      return hits;
    },
  },
  {
    id: "SEC-006",
    name: "Encryption in transit",
    version: 1,
    category: "security",
    description:
      "Load balancers serve HTTPS; plain HTTP is not acceptable for confidential or regulated data.",
    severity: "high",
    resourceKinds: ["aws.alb"],
    requiredEvidence: "listener_protocol of the load balancer and the data classification.",
    remediation: "Use an HTTPS listener with an ACM certificate; redirect HTTP to HTTPS.",
    blocking: true,
    overridable: false,
    references: [
      AWS(
        "Elastic Load Balancing: HTTPS listeners",
        "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/create-https-listener.html",
      ),
      TF("lb_listener"),
    ],
    canDisable: true,
    knowledgeQuery: "application load balancer HTTPS listener certificate",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const alb of ofKind(ctx, "aws.alb")) {
        const proto = val(alb, "listener_protocol");
        const publicAlb = val(alb, "scheme") === "internet-facing";
        if (proto === undefined) {
          if (publicAlb)
            hits.push({
              subject: alb.id,
              resourceIds: [alb.id],
              message: `Listener protocol of ${describe(alb)} is not specified`,
              evidence: "listener_protocol is unknown; scheme = internet-facing.",
              severity: "info",
              assessment: "insufficient_information",
              blocking: false,
            });
          continue;
        }
        if (proto !== "HTTP") continue;
        if (sensitive(ctx))
          hits.push({
            subject: alb.id,
            resourceIds: [alb.id],
            message: `${describe(alb)} serves ${ctx.facts.classification} data over plain HTTP`,
            evidence: `listener_protocol = HTTP; data classification is ${ctx.facts.classification}.`,
          });
        else
          hits.push({
            subject: alb.id,
            resourceIds: [alb.id],
            message: `${describe(alb)} serves plain HTTP`,
            evidence: `listener_protocol = HTTP; scheme = ${String(val(alb, "scheme") ?? "unknown")}.`,
            severity: publicAlb ? "medium" : "low",
            assessment: "recommendation",
            blocking: false,
          });
      }
      return hits;
    },
  },
  {
    id: "SEC-007",
    name: "Public exposure matches the requirements",
    version: 1,
    category: "security",
    description:
      "Nothing is reachable from the internet when the requirements say the system is internal only.",
    severity: "high",
    resourceKinds: ["aws.alb", "aws.eks_cluster"],
    requiredEvidence: "The internet-facing setting and the stated public-exposure requirement.",
    remediation:
      "Make the resource internal, or change the public-exposure requirement if exposure is intended.",
    blocking: true,
    overridable: false,
    references: [WA_SEC],
    canDisable: true,
    knowledgeQuery: "internal load balancer private endpoint",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      const exposed = [
        ...ofKind(ctx, "aws.alb")
          .filter((r) => val(r, "scheme") === "internet-facing")
          .map((r) => ({ r, what: "scheme = internet-facing" })),
        ...ofKind(ctx, "aws.eks_cluster")
          .filter((r) => val(r, "endpoint_public_access") === true)
          .map((r) => ({ r, what: "endpoint_public_access = true" })),
      ];
      for (const { r, what } of exposed) {
        if (ctx.facts.exposure === "internal_only")
          hits.push({
            subject: r.id,
            resourceIds: [r.id],
            message: `${CATALOG[r.kind].label} ${describe(r)} is reachable from the internet, but the system is internal only`,
            evidence: `${what}; requirement security.publicExposure = internal_only.`,
          });
        else if (ctx.facts.exposure === undefined)
          hits.push({
            subject: r.id,
            resourceIds: [r.id],
            message: `${CATALOG[r.kind].label} ${describe(r)} is internet-facing; the public-exposure requirement is not decided`,
            evidence: `${what}; security.publicExposure is not specified.`,
            severity: "info",
            assessment: "insufficient_information",
            blocking: false,
            remediation: "Decide the public-exposure requirement so Atlas can check it.",
          });
      }
      return hits;
    },
  },
  {
    id: "SEC-008",
    name: "Secure defaults",
    version: 1,
    category: "security",
    description: "Container registries scan images and use immutable tags; Kubernetes APIs are private.",
    severity: "low",
    resourceKinds: ["aws.ecr_repository", "aws.eks_cluster"],
    requiredEvidence: "The insecure setting.",
    remediation: "Enable scan_on_push, use IMMUTABLE tags, keep the EKS endpoint private.",
    blocking: false,
    overridable: false,
    references: [
      AWS(
        "Amazon ECR: image scanning",
        "https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html",
      ),
      AWS(
        "Amazon EKS: cluster endpoint access",
        "https://docs.aws.amazon.com/eks/latest/userguide/cluster-endpoint.html",
      ),
      TF("ecr_repository"),
    ],
    canDisable: true,
    knowledgeQuery: "ECR scan on push immutable tags EKS private endpoint",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const repo of ofKind(ctx, "aws.ecr_repository")) {
        if (val(repo, "scan_on_push") === false)
          hits.push({
            subject: `${repo.id}:scan`,
            resourceIds: [repo.id],
            message: `Image scanning is off for ${describe(repo)}`,
            evidence: "scan_on_push = false.",
            assessment: "recommendation",
          });
        if (val(repo, "image_tag_mutability") === "MUTABLE")
          hits.push({
            subject: `${repo.id}:tags`,
            resourceIds: [repo.id],
            message: `Tags can be overwritten in ${describe(repo)}`,
            evidence: "image_tag_mutability = MUTABLE.",
            assessment: "recommendation",
          });
      }
      if (ctx.facts.exposure !== "internal_only")
        for (const c of ofKind(ctx, "aws.eks_cluster"))
          if (val(c, "endpoint_public_access") === true)
            hits.push({
              subject: c.id,
              resourceIds: [c.id],
              message: `Kubernetes API of ${describe(c)} is public`,
              evidence: "endpoint_public_access = true.",
              severity: "medium",
              assessment: "recommendation",
            });
      return hits;
    },
  },

  // ── Networking ────────────────────────────────────────────────────────────
  {
    id: "NET-001",
    name: "Subnet tier matches routing",
    version: 1,
    category: "network",
    description: "Public subnets route to an internet gateway; private subnets do not.",
    severity: "high",
    resourceKinds: ["aws.subnet", "aws.route_table"],
    requiredEvidence: "The subnet tier and the route tables associated with it.",
    remediation:
      "Associate public subnets with a route table that routes via the internet gateway, and private subnets with one that routes via a NAT gateway.",
    blocking: true,
    overridable: false,
    references: [VPC_RT, VPC_SUBNETS, TF("route_table")],
    canDisable: true,
    knowledgeQuery: "public subnet route table internet gateway private subnet",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const s of ofKind(ctx, "aws.subnet")) {
        const tier = tierOf(s);
        if (!tier) continue;
        const { tables, via } = routesViaKind(ctx, s, "aws.internet_gateway");
        if (tier === "public" && !via.length)
          hits.push({
            subject: s.id,
            resourceIds: [s.id, ...tables.map((t) => t.id)],
            message: `Public subnet ${describe(s)} has no route to an internet gateway`,
            evidence: tables.length
              ? `Associated route tables (${tables.map((t) => t.id).join(", ")}) do not route via an internet gateway.`
              : "No route table is associated with the subnet.",
          });
        if (tier === "private" && via.length)
          hits.push({
            subject: s.id,
            resourceIds: [s.id, ...tables.map((t) => t.id), ...via.map((g) => g.id)],
            message: `Private subnet ${describe(s)} routes directly to the internet`,
            evidence: `Associated route table(s) route via internet gateway ${via.map((g) => g.id).join(", ")}; the subnet is effectively public.`,
          });
      }
      return hits;
    },
  },
  {
    id: "NET-002",
    name: "NAT gateways in public subnets",
    version: 1,
    category: "network",
    description: "A NAT gateway must sit in a public subnet to reach the internet.",
    severity: "high",
    resourceKinds: ["aws.nat_gateway"],
    requiredEvidence: "The subnet that contains the NAT gateway and its tier.",
    remediation: "Place the NAT gateway in a public subnet.",
    blocking: true,
    overridable: false,
    references: [
      AWS(
        "Amazon VPC: NAT gateways",
        "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html",
      ),
      TF("nat_gateway"),
    ],
    canDisable: true,
    knowledgeQuery: "NAT gateway public subnet elastic IP",
    evaluate: (ctx) =>
      ofKind(ctx, "aws.nat_gateway").flatMap((n) => {
        const parent = n.parentId ? ctx.byId.get(n.parentId) : undefined;
        if (!parent || parent.kind !== "aws.subnet") return [];
        const tier = tierOf(parent);
        if (tier === "public") return [];
        return [
          {
            subject: n.id,
            resourceIds: [n.id, parent.id],
            message: tier
              ? `NAT gateway ${describe(n)} is in private subnet ${parent.id}`
              : `Tier of the subnet holding NAT gateway ${describe(n)} is unknown`,
            evidence: `parentId = ${parent.id}; tier = ${tier ?? "unknown"}.`,
            ...(tier
              ? {}
              : {
                  severity: "info" as const,
                  assessment: "insufficient_information" as const,
                  blocking: false,
                }),
          },
        ];
      }),
  },
  {
    id: "NET-003",
    name: "Gateways and routes are connected",
    version: 1,
    category: "network",
    description:
      "VPCs with public subnets have an internet gateway; route tables route via gateways of their own VPC; NAT gateways are used.",
    severity: "high",
    resourceKinds: ["aws.vpc", "aws.internet_gateway", "aws.nat_gateway", "aws.route_table"],
    requiredEvidence: "The missing or mismatched gateway, route table or VPC.",
    remediation:
      "Add the internet gateway to the VPC, and route each route table only via gateways in the same VPC.",
    blocking: true,
    overridable: false,
    references: [
      AWS(
        "Amazon VPC: internet gateways",
        "https://docs.aws.amazon.com/vpc/latest/userguide/VPC_Internet_Gateway.html",
      ),
      VPC_RT,
    ],
    canDisable: true,
    knowledgeQuery: "internet gateway attach VPC route table",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      const vpcOf = (r: Resource): string | undefined => {
        let cur: Resource | undefined = r;
        for (let i = 0; cur && i < 10; i++) {
          if (cur.kind === "aws.vpc") return cur.id;
          cur = cur.parentId ? ctx.byId.get(cur.parentId) : undefined;
        }
        return undefined;
      };
      for (const vpc of ofKind(ctx, "aws.vpc")) {
        const publicSubnets = ofKind(ctx, "aws.subnet").filter(
          (s) => s.parentId === vpc.id && tierOf(s) === "public",
        );
        const igws = ofKind(ctx, "aws.internet_gateway").filter((g) => g.parentId === vpc.id);
        if (publicSubnets.length && !igws.length)
          hits.push({
            subject: vpc.id,
            resourceIds: [vpc.id, ...publicSubnets.map((s) => s.id)],
            message: `VPC ${describe(vpc)} has public subnets but no internet gateway`,
            evidence: `Public subnets: ${publicSubnets.map((s) => s.id).join(", ")}; no internet gateway inside the VPC.`,
          });
      }
      for (const rt of ofKind(ctx, "aws.route_table"))
        for (const g of [
          ...related(ctx, rt.id, "routes_via", "aws.internet_gateway"),
          ...related(ctx, rt.id, "routes_via", "aws.nat_gateway"),
        ])
          if (vpcOf(rt) && vpcOf(g) && vpcOf(rt) !== vpcOf(g))
            hits.push({
              subject: `${rt.id}:${g.id}`,
              resourceIds: [rt.id, g.id],
              message: `Route table ${describe(rt)} routes via ${g.id} in another VPC`,
              evidence: `${rt.id} is in ${vpcOf(rt)}; ${g.id} is in ${vpcOf(g)}.`,
            });
      for (const n of ofKind(ctx, "aws.nat_gateway"))
        if (!relatedTo(ctx, n.id, "routes_via", "aws.route_table").length)
          hits.push({
            subject: n.id,
            resourceIds: [n.id],
            message: `NAT gateway ${describe(n)} is not used by any route table`,
            evidence: "No route table routes via it; it still costs money every hour.",
            severity: "low",
            assessment: "recommendation",
            blocking: false,
            remediation: "Route the private subnets' route table via it, or remove it.",
          });
      return hits;
    },
  },
  {
    id: "NET-004",
    name: "Load balancer placement",
    version: 1,
    category: "network",
    description:
      "Application Load Balancers span at least two Availability Zones; internet-facing ones use public subnets.",
    severity: "high",
    resourceKinds: ["aws.alb"],
    requiredEvidence: "The subnets the load balancer uses, their tiers and Availability Zones.",
    remediation:
      "Attach the load balancer to one subnet in each of at least two AZs, public subnets for internet-facing load balancers.",
    blocking: true,
    overridable: false,
    references: [
      AWS(
        "Elastic Load Balancing: Application Load Balancers (subnets)",
        "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/application-load-balancers.html",
      ),
      TF("lb"),
    ],
    canDisable: false,
    knowledgeQuery: "application load balancer subnets availability zones",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const alb of ofKind(ctx, "aws.alb")) {
        const subnets = subnetsOf(ctx, alb.id);
        if (!subnets.length) continue; // DEP-001 reports missing subnets
        const { zones, unknown } = zonesOf(subnets);
        if (zones.length < 2) {
          hits.push(
            unknown.length && zones.length + unknown.length >= 2
              ? {
                  subject: `${alb.id}:az`,
                  resourceIds: [alb.id, ...unknown],
                  message: `Availability Zones of the subnets used by ${describe(alb)} are not all known`,
                  evidence: `Known zones: ${zones.join(", ") || "none"}; unknown for ${unknown.join(", ")}.`,
                  severity: "info",
                  assessment: "insufficient_information",
                  blocking: false,
                }
              : {
                  subject: `${alb.id}:az`,
                  resourceIds: [alb.id, ...subnets.map((s) => s.id)],
                  message: `${describe(alb)} uses subnets in fewer than two Availability Zones`,
                  evidence: `Subnets ${subnets.map((s) => s.id).join(", ")} are in ${zones.join(", ") || "no known zone"}; AWS requires at least two.`,
                },
          );
        }
        const scheme = val(alb, "scheme");
        const wrong = subnets.filter((s) =>
          scheme === "internet-facing"
            ? tierOf(s) === "private"
            : scheme === "internal"
              ? tierOf(s) === "public"
              : false,
        );
        if (wrong.length)
          hits.push({
            subject: `${alb.id}:tier`,
            resourceIds: [alb.id, ...wrong.map((s) => s.id)],
            message: `${scheme === "internet-facing" ? "Internet-facing" : "Internal"} load balancer ${describe(alb)} uses ${scheme === "internet-facing" ? "private" : "public"} subnets`,
            evidence: `scheme = ${String(scheme)}; subnets ${wrong.map((s) => `${s.id} (${tierOf(s)})`).join(", ")}.`,
            ...(scheme === "internal"
              ? { severity: "medium" as const, assessment: "recommendation" as const, blocking: false }
              : {}),
          });
      }
      return hits;
    },
  },
  {
    id: "NET-005",
    name: "Compute in private subnets",
    version: 1,
    category: "network",
    description:
      "Application compute runs in private subnets behind the load balancer, not in public subnets.",
    severity: "medium",
    resourceKinds: COMPUTE,
    requiredEvidence: "The public subnets the compute resource uses.",
    remediation: "Move the compute to private subnets and expose it only through the load balancer.",
    blocking: true,
    overridable: true,
    references: [VPC_SUBNETS, WA_SEC],
    canDisable: true,
    knowledgeQuery: "ECS tasks private subnets behind load balancer",
    evaluate: (ctx) =>
      ofKind(ctx, ...COMPUTE).flatMap((c) => {
        const pub = subnetsOf(ctx, c.id).filter((s) => tierOf(s) === "public");
        return pub.length
          ? [
              {
                subject: c.id,
                resourceIds: [c.id, ...pub.map((s) => s.id)],
                message: `${CATALOG[c.kind].label} ${describe(c)} runs in public subnets`,
                evidence: `Uses public subnet(s) ${pub.map((s) => s.id).join(", ")}${sensitive(ctx) ? `; data classification is ${ctx.facts.classification}` : ""}.`,
                severity: sensitive(ctx) ? ("high" as const) : ("medium" as const),
                overridable: !sensitive(ctx),
              },
            ]
          : [];
      }),
  },
  {
    id: "NET-006",
    name: "Private subnets have egress where compute needs it",
    version: 1,
    category: "network",
    description:
      "Private subnets that run compute have an outbound route (NAT) so images and updates can be pulled.",
    severity: "medium",
    resourceKinds: ["aws.subnet"],
    requiredEvidence: "The private subnet, the compute using it and its route tables.",
    remediation:
      "Route the subnet's route table via a NAT gateway, or add VPC endpoints for ECR, S3 and CloudWatch Logs.",
    blocking: false,
    overridable: false,
    references: [
      AWS(
        "Amazon VPC: NAT gateways",
        "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html",
      ),
      VPC_RT,
    ],
    canDisable: true,
    knowledgeQuery: "private subnet NAT gateway outbound internet ECR VPC endpoints",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const s of ofKind(ctx, "aws.subnet").filter((x) => tierOf(x) === "private")) {
        const users = ofKind(ctx, ...COMPUTE).filter((c) => subnetsOf(ctx, c.id).some((x) => x.id === s.id));
        const { tables, via } = routesViaKind(ctx, s, "aws.nat_gateway");
        if (!tables.length)
          hits.push({
            subject: `${s.id}:rt`,
            resourceIds: [s.id],
            message: `Private subnet ${describe(s)} has no route table association`,
            evidence: "No route table is associated; it falls back to the VPC main route table.",
            severity: "low",
            assessment: "recommendation",
          });
        else if (users.length && !via.length)
          hits.push({
            subject: s.id,
            resourceIds: [s.id, ...users.map((u) => u.id), ...tables.map((t) => t.id)],
            message: `Compute in private subnet ${describe(s)} has no outbound route`,
            evidence: `${users.map((u) => u.id).join(", ")} use it; route tables ${tables.map((t) => t.id).join(", ")} do not route via a NAT gateway.`,
          });
      }
      return hits;
    },
  },

  // ── Availability and reliability ──────────────────────────────────────────
  {
    id: "AV-001",
    name: "Multiple Availability Zones when availability matters",
    version: 1,
    category: "availability",
    description:
      "When the requirements ask for high or mission-critical availability, compute and data span at least two Availability Zones (three recommended for mission-critical).",
    severity: "high",
    resourceKinds: [...COMPUTE, "aws.rds_postgres"],
    requiredEvidence: "The availability requirement and the zones of the subnets the resource uses.",
    remediation: "Use subnets in at least two Availability Zones.",
    blocking: true,
    overridable: true,
    references: [WA_REL, VPC_SUBNETS],
    canDisable: true,
    knowledgeQuery: "multiple availability zones high availability",
    evaluate: (ctx) => {
      if (!highAvailability(ctx)) return [];
      const hits: RuleHit[] = [];
      for (const r of ofKind(
        ctx,
        "aws.ecs_service",
        "aws.autoscaling_group",
        "aws.eks_node_group",
        "aws.rds_postgres",
      )) {
        const subnets = subnetsOf(ctx, r.id);
        if (!subnets.length) continue;
        const { zones, unknown } = zonesOf(subnets);
        if (zones.length < 2 && unknown.length)
          hits.push({
            subject: r.id,
            resourceIds: [r.id, ...unknown],
            message: `Availability Zones used by ${describe(r)} are unknown`,
            evidence: `Known zones: ${zones.join(", ") || "none"}; unknown for ${unknown.join(", ")}.`,
            severity: "info",
            assessment: "insufficient_information",
            blocking: false,
          });
        else if (zones.length < 2)
          hits.push({
            subject: r.id,
            resourceIds: [r.id, ...subnets.map((s) => s.id)],
            message: `${CATALOG[r.kind].label} ${describe(r)} runs in a single Availability Zone`,
            evidence: `Requirement availability.target = ${ctx.facts.availability}; zones used: ${zones.join(", ") || "none"}.`,
          });
        else if (
          ctx.facts.availability === "mission_critical" &&
          zones.length < 3 &&
          r.kind !== "aws.rds_postgres"
        )
          hits.push({
            subject: `${r.id}:3az`,
            resourceIds: [r.id],
            message: `${describe(r)} uses ${zones.length} Availability Zones; three are recommended for mission-critical`,
            evidence: `Zones: ${zones.join(", ")}; availability.target = mission_critical.`,
            severity: "medium",
            assessment: "recommendation",
            blocking: false,
          });
      }
      return hits;
    },
  },
  {
    id: "AV-002",
    name: "Database redundancy",
    version: 1,
    category: "availability",
    description: "Databases run Multi-AZ and keep automated backups when availability matters.",
    severity: "high",
    resourceKinds: ["aws.rds_postgres"],
    requiredEvidence: "multi_az, backup_retention_days and the availability requirement.",
    remediation: "Enable Multi-AZ and keep automated backups for at least 7 days.",
    blocking: true,
    overridable: true,
    references: [
      AWS(
        "Amazon RDS: Multi-AZ deployments",
        "https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZ.html",
      ),
      TF("db_instance"),
      WA_REL,
    ],
    canDisable: true,
    knowledgeQuery: "RDS Multi-AZ automated backups retention",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      for (const db of ofKind(ctx, "aws.rds_postgres")) {
        if (val(db, "multi_az") === false) {
          if (highAvailability(ctx))
            hits.push({
              subject: `${db.id}:multi_az`,
              resourceIds: [db.id],
              message: `Database ${describe(db)} is single-AZ but availability must be ${ctx.facts.availability?.replace("_", "-")}`,
              evidence: `multi_az = false; availability.target = ${ctx.facts.availability}.`,
            });
          else if (ctx.facts.availability === undefined)
            hits.push({
              subject: `${db.id}:multi_az`,
              resourceIds: [db.id],
              message: `Database ${describe(db)} is a single point of failure`,
              evidence: "multi_az = false; availability requirement not decided.",
              severity: "low",
              assessment: "recommendation",
              blocking: false,
            });
        }
        const days = val(db, "backup_retention_days");
        if (typeof days === "number" && days === 0 && ctx.facts.availability !== "best_effort")
          hits.push({
            subject: `${db.id}:backups`,
            resourceIds: [db.id],
            message: `Automated backups are disabled for ${describe(db)}`,
            evidence: "backup_retention_days = 0.",
            blocking: highAvailability(ctx),
            assessment: highAvailability(ctx) ? "violation" : "recommendation",
          });
        else if (typeof days === "number" && days < 7 && ctx.facts.availability === "mission_critical")
          hits.push({
            subject: `${db.id}:backups`,
            resourceIds: [db.id],
            message: `Backups of ${describe(db)} are kept only ${days} days`,
            evidence: `backup_retention_days = ${days}; availability.target = mission_critical.`,
            severity: "medium",
            assessment: "recommendation",
            blocking: false,
          });
      }
      return hits;
    },
  },
  {
    id: "AV-003",
    name: "No single compute instance",
    version: 1,
    category: "availability",
    description: "Services keep at least two running copies when availability matters.",
    severity: "high",
    resourceKinds: ["aws.ecs_service", "aws.autoscaling_group", "aws.eks_node_group"],
    requiredEvidence: "The desired/minimum count and the availability requirement.",
    remediation: "Run at least two tasks, instances or nodes, spread across Availability Zones.",
    blocking: true,
    overridable: true,
    references: [WA_REL],
    canDisable: true,
    knowledgeQuery: "ECS service desired count auto scaling group minimum size high availability",
    evaluate: (ctx) => {
      if (ctx.facts.availability === "best_effort") return [];
      const keyOf: Partial<Record<ResourceKind, string>> = {
        "aws.ecs_service": "desired_count",
        "aws.autoscaling_group": "min_size",
        "aws.eks_node_group": "min_size",
      };
      return ofKind(ctx, "aws.ecs_service", "aws.autoscaling_group", "aws.eks_node_group").flatMap((r) => {
        const key = keyOf[r.kind]!;
        const n = val(r, key);
        if (typeof n !== "number" || n >= 2) return [];
        return [
          highAvailability(ctx)
            ? {
                subject: r.id,
                resourceIds: [r.id],
                message: `${describe(r)} runs a single copy`,
                evidence: `${key} = ${n}; availability.target = ${ctx.facts.availability}.`,
              }
            : {
                subject: r.id,
                resourceIds: [r.id],
                message: `${describe(r)} is a single point of failure`,
                evidence: `${key} = ${n}; availability requirement not decided.`,
                severity: "low" as const,
                assessment: "recommendation" as const,
                blocking: false,
              },
        ];
      });
    },
  },
  {
    id: "AV-004",
    name: "Zonal NAT gateways",
    version: 1,
    category: "availability",
    description:
      "With high availability, each Availability Zone with private compute has its own NAT gateway.",
    severity: "medium",
    resourceKinds: ["aws.nat_gateway"],
    requiredEvidence: "The number of NAT gateways and the zones of private subnets.",
    remediation:
      "Add one NAT gateway per Availability Zone and route each zone's private subnets through it.",
    blocking: false,
    overridable: false,
    references: [
      AWS(
        "Amazon VPC: NAT gateways",
        "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html",
      ),
      WA_REL,
    ],
    canDisable: true,
    knowledgeQuery: "NAT gateway per availability zone resilience",
    evaluate: (ctx) => {
      if (!highAvailability(ctx)) return [];
      const nats = ofKind(ctx, "aws.nat_gateway");
      const { zones } = zonesOf(ofKind(ctx, "aws.subnet").filter((s) => tierOf(s) === "private"));
      if (!nats.length || nats.length >= zones.length) return [];
      return [
        {
          subject: "nat",
          resourceIds: nats.map((n) => n.id),
          message: `${nats.length} NAT gateway(s) serve private subnets in ${zones.length} Availability Zones`,
          evidence: `NAT gateways: ${nats.map((n) => n.id).join(", ")}; private zones: ${zones.join(", ")}.`,
          assessment: "recommendation",
        },
      ];
    },
  },
  {
    id: "DEP-001",
    name: "Required dependencies present",
    version: 1,
    category: "availability",
    description: "Services, load balancers and node groups have the resources they cannot run without.",
    severity: "high",
    resourceKinds: ["aws.ecs_service", "aws.alb", "aws.autoscaling_group", "aws.eks_node_group"],
    requiredEvidence: "The missing relationship.",
    remediation: "Connect the missing dependency on the canvas.",
    blocking: true,
    overridable: false,
    references: [TF("ecs_service"), TF("lb"), TF("eks_node_group")],
    canDisable: false,
    knowledgeQuery: "ECS service task definition cluster load balancer target group",
    evaluate: (ctx) => {
      const hits: RuleHit[] = [];
      const need = (r: Resource, ok: boolean, what: string, extra: Partial<RuleHit> = {}) => {
        if (!ok)
          hits.push({
            subject: `${r.id}:${what.replace(/\W+/g, "_")}`,
            resourceIds: [r.id],
            message: `${CATALOG[r.kind].label} ${describe(r)} has no ${what}`,
            evidence: `No relationship from ${r.id} to a ${what}.`,
            ...extra,
          });
      };
      for (const s of ofKind(ctx, "aws.ecs_service")) {
        need(s, related(ctx, s.id, "uses", "aws.ecs_task_definition").length > 0, "task definition");
        need(s, related(ctx, s.id, "uses", "aws.ecs_cluster").length > 0, "ECS cluster");
        need(s, subnetsOf(ctx, s.id).length > 0, "subnet");
      }
      for (const a of ofKind(ctx, "aws.autoscaling_group"))
        need(a, subnetsOf(ctx, a.id).length > 0, "subnet");
      for (const n of ofKind(ctx, "aws.eks_node_group")) {
        need(n, related(ctx, n.id, "uses", "aws.eks_cluster").length > 0, "EKS cluster");
        need(n, subnetsOf(ctx, n.id).length > 0, "subnet");
      }
      for (const lb of ofKind(ctx, "aws.alb")) {
        need(lb, subnetsOf(ctx, lb.id).length > 0, "subnet");
        need(lb, related(ctx, lb.id, "routes_to").length > 0, "target", {
          severity: "medium",
          assessment: "recommendation",
          blocking: false,
        });
      }
      return hits;
    },
  },
];

export const RULE_IDS = RULES.map((r) => r.id);

export function getRule(id: string): RuleDefinition | undefined {
  return RULES.find((r) => r.id === id);
}

/** Public, serializable view of a rule (no evaluate function) for APIs and UIs. */
export type RuleInfo = Omit<RuleDefinition, "evaluate">;
export function describeRules(): RuleInfo[] {
  return RULES.map(({ evaluate: _e, ...info }) => info);
}
