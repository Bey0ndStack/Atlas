import { describe, expect, it } from "vitest";
import type { Relationship, Resource } from "../ir/architecture-ir";
import type { ArchModel } from "./common";
import { dataModule } from "./data";
import { NETWORK_MODULE_INPUTS } from "./module";

/** Fixture local to this file: a decided property, and a resource or relationship built from it. */
const prov = (state: "specified" | "inferred" | "unknown" = "specified") => ({
  state,
  source: { kind: "user" as const },
  evidence: [],
  revision: 1,
  ...(state === "inferred" ? { rationale: "test" } : {}),
});
const prop = (value: string | number | boolean, state: "specified" | "inferred" = "specified") => ({
  value,
  provenance: prov(state),
});

const resource = (
  id: string,
  kind: Resource["kind"],
  properties: Record<string, ReturnType<typeof prop>>,
  parentId?: string,
): Resource => ({ id, kind, name: id, parentId, properties, provenance: prov(), layout: undefined });
const rel = (id: string, type: Relationship["type"], from: string, to: string): Relationship => ({
  id,
  type,
  from,
  to,
  provenance: prov(),
});

const dbProps = () => ({
  engine_version: prop("16"),
  instance_class: prop("db.t4g.medium"),
  allocated_storage_gb: prop(50),
  multi_az: prop(true),
  publicly_accessible: prop(false),
  storage_encrypted: prop(true),
  backup_retention_days: prop(7),
});
const bucketProps = () => ({
  versioning: prop(true),
  block_public_access: prop(true),
  encryption: prop("SSE-KMS"),
});

const model = (over: { db?: Record<string, unknown>; bucket?: Record<string, unknown> } = {}): ArchModel => ({
  resources: [
    resource("vpc_main", "aws.vpc", { cidr_block: prop("10.0.0.0/16") }),
    resource("private_b", "aws.subnet", { availability_zone: prop("eu-west-1b") }, "vpc_main"),
    resource("private_a", "aws.subnet", { availability_zone: prop("eu-west-1a") }, "vpc_main"),
    resource("db_sg", "aws.security_group", {}, "vpc_main"),
    resource("app_db", "aws.rds_postgres", { ...dbProps(), ...over.db }, "vpc_main"),
    resource("assets", "aws.s3_bucket", { ...bucketProps(), ...over.bucket }),
  ],
  relationships: [
    rel("db_subnet_b", "uses", "app_db", "private_b"),
    rel("db_subnet_a", "uses", "app_db", "private_a"),
    rel("db_sg_rel", "secured_by", "app_db", "db_sg"),
  ],
});

const GOLDEN_MAIN = `resource "aws_db_subnet_group" "app_db" {
  name       = "\${var.name_prefix}-app-db"
  subnet_ids = [var.subnet_ids["private_a"], var.subnet_ids["private_b"]]
  tags       = { Name = "\${var.name_prefix}-app_db" }
}

resource "aws_db_instance" "app_db" {
  identifier                  = "\${var.name_prefix}-app-db"
  engine                      = "postgres"
  engine_version              = "16"
  instance_class              = "db.t4g.medium"
  allocated_storage           = 50
  multi_az                    = true
  storage_encrypted           = true
  publicly_accessible         = false
  backup_retention_period     = 7
  db_subnet_group_name        = aws_db_subnet_group.app_db.name
  vpc_security_group_ids      = [var.security_group_ids["db_sg"]]
  username                    = "dbadmin"
  manage_master_user_password = true
  final_snapshot_identifier   = "\${var.name_prefix}-app-db-final"
  tags                        = { Name = "\${var.name_prefix}-app_db" }
}

resource "aws_s3_bucket" "assets" {
  bucket_prefix = "\${var.name_prefix}-assets-"
  tags          = { Name = "\${var.name_prefix}-assets" }
}

resource "aws_s3_bucket_public_access_block" "assets" {
  bucket                  = aws_s3_bucket.assets.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "assets" {
  bucket = aws_s3_bucket.assets.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "aws:kms"
    }
  }
}

resource "aws_s3_bucket_versioning" "assets" {
  bucket = aws_s3_bucket.assets.id

  versioning_configuration {
    status = "Enabled"
  }
}
`;

const reasons = (m: ArchModel) => dataModule.render(m).refusals.map((r) => `${r.resourceId}: ${r.reason}`);

describe("data module", () => {
  it("declares its kinds, relationships and the shared network inputs", () => {
    expect(dataModule.name).toBe("data");
    expect(dataModule.kinds).toEqual(["aws.rds_postgres", "aws.s3_bucket"]);
    expect(dataModule.relationships).toEqual(["uses", "secured_by"]);
    expect(dataModule.inputs).toBe(NETWORK_MODULE_INPUTS);
  });

  it("renders the expected RDS and S3 code from specified properties", () => {
    const out = dataModule.render(model());
    expect(out.refusals).toEqual([]);
    expect(out.main).toBe(GOLDEN_MAIN);
  });

  it("is byte-stable and independent of input order", () => {
    const m = model();
    const first = dataModule.render(m);
    expect(dataModule.render(m)).toEqual(first);
    const shuffled = { resources: [...m.resources].reverse(), relationships: [...m.relationships].reverse() };
    expect(dataModule.render(shuffled)).toEqual(first);
  });

  it("writes outputs keyed by Atlas id, with unique names", () => {
    const out = dataModule.render(model());
    expect(out.outputs.map((o) => o.name)).toEqual([
      "db_instance_ids",
      "db_instance_endpoints",
      "db_master_secret_arns",
      "s3_bucket_ids",
      "s3_bucket_arns",
    ]);
    expect(out.outputs.find((o) => o.name === "db_master_secret_arns")!.entries).toEqual([
      ["app_db", "aws_db_instance.app_db.master_user_secret[0].secret_arn"],
    ]);
    expect(out.outputs.find((o) => o.name === "s3_bucket_arns")!.entries).toEqual([
      ["assets", "aws_s3_bucket.assets.arn"],
    ]);
  });

  it("never writes a password and always uses a managed one", () => {
    const main = dataModule.render(model()).main;
    expect(main).toContain("manage_master_user_password = true");
    expect(main).not.toMatch(/\bpassword\s*=/);
  });

  it("uses SSE-S3 (AES256) and omits versioning when versioning is false", () => {
    const main = dataModule.render(
      model({ bucket: { encryption: prop("SSE-S3"), versioning: prop(false) } }),
    ).main;
    expect(main).toContain('sse_algorithm = "AES256"');
    expect(main).not.toContain("aws_s3_bucket_versioning");
  });

  it("writes a public database only when explicitly specified, and warns in the assumptions", () => {
    const out = dataModule.render(model({ db: { publicly_accessible: prop(true) } }));
    expect(out.refusals).toEqual([]);
    expect(out.main).toContain("publicly_accessible         = true");
    expect(out.assumptions.some((a) => a.startsWith("WARNING: app_db"))).toBe(true);
    expect(dataModule.render(model()).assumptions.some((a) => a.startsWith("WARNING"))).toBe(false);
  });

  describe("refusals", () => {
    it.each([
      [
        "public access not blocked",
        { bucket: { block_public_access: prop(false) } },
        "assets: block_public_access is false",
      ],
      [
        "encryption inferred",
        { bucket: { encryption: prop("SSE-S3", "inferred") } },
        "assets: encryption is inferred",
      ],
      [
        "block_public_access inferred",
        { bucket: { block_public_access: prop(true, "inferred") } },
        "assets: block_public_access is inferred",
      ],
      [
        "unknown encryption algorithm",
        { bucket: { encryption: prop("none") } },
        "assets: encryption must be SSE-S3 or SSE-KMS",
      ],
      [
        "unencrypted database",
        { db: { storage_encrypted: prop(false) } },
        "app_db: storage_encrypted is false",
      ],
      [
        "database encryption inferred",
        { db: { storage_encrypted: prop(true, "inferred") } },
        "app_db: storage_encrypted is inferred",
      ],
      [
        "inferred public access",
        { db: { publicly_accessible: prop(true, "inferred") } },
        "app_db: publicly_accessible is inferred",
      ],
      [
        "invalid backup retention",
        { db: { backup_retention_days: prop(99) } },
        "app_db: backup_retention_days must be",
      ],
      ["invalid storage", { db: { allocated_storage_gb: prop(5) } }, "app_db: allocated_storage_gb must be"],
      [
        "invalid instance class",
        { db: { instance_class: prop('db.x"; } resource "x') } },
        "app_db: instance_class must look like",
      ],
    ])("refuses %s", (_name, over, expected) => {
      const found = reasons(model(over));
      expect(
        found.some((r) => r.startsWith(expected)),
        found.join("\n"),
      ).toBe(true);
    });

    it("refuses a property that is missing instead of defaulting it", () => {
      const m = model();
      delete m.resources.find((r) => r.id === "assets")!.properties.encryption;
      expect(reasons(m)).toContain("assets: encryption has no value; Atlas does not choose one");
    });

    it("refuses a database with fewer than two subnets, no security group, or subnets in one zone", () => {
      const m = model();
      expect(
        reasons({ ...m, relationships: m.relationships.filter((r) => r.id !== "db_subnet_b") }).join("\n"),
      ).toContain("at least two subnets");
      expect(
        reasons({ ...m, relationships: m.relationships.filter((r) => r.type !== "secured_by") }).join("\n"),
      ).toContain("no security group");
      const sameZone = {
        ...m,
        resources: m.resources.map((r) =>
          r.id === "private_b"
            ? resource("private_b", "aws.subnet", { availability_zone: prop("eu-west-1a") }, "vpc_main")
            : r,
        ),
      };
      expect(reasons(sameZone).join("\n")).toContain("different availability zones");
    });

    it("refuses subnets from another VPC and writes nothing for the refused resource", () => {
      const m = model();
      const moved = {
        ...m,
        resources: [
          ...m.resources.filter((r) => r.id !== "private_b"),
          resource("private_b", "aws.subnet", { availability_zone: prop("eu-west-1b") }, "other_vpc"),
        ],
      };
      const out = dataModule.render(moved);
      expect(out.refusals.map((r) => r.reason).join("\n")).toContain("not in the same VPC");
      expect(out.main).not.toContain("aws_db_instance");
      expect(out.main).toContain("aws_s3_bucket");
    });
  });
});
