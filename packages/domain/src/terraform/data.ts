import type { Resource } from "../ir/architecture-ir";
import { byText, nameTag, networkRef, ofKind, ref, relationshipsFrom, type ArchModel } from "./common";
import { alignedAttributes, block, file, hclList, hclString, type Attribute } from "./hcl";
import { NETWORK_MODULE_INPUTS, type RenderedModule, type TemplateModule } from "./module";

/** Kinds the data module has templates for. */
export const DATA_KINDS = ["aws.rds_postgres", "aws.s3_bucket"] as const;

/** Relationships owned by the data module (the `from` resource is an RDS instance). */
export const DATA_RELATIONSHIPS = ["uses", "secured_by"] as const;

/**
 * Master user name of a managed RDS instance. It is an identifier, not a secret: the catalog has no property for it, so
 * the generator states it as an assumption. The password is never written; RDS creates and rotates it in Secrets Manager.
 */
const DB_MASTER_USERNAME = "dbadmin";

type Refusal = { resourceId: string; reason: string };

/** Provenance states that count as a person's decision. `inferred` is not enough for security-relevant values. */
const DECIDED = new Set(["specified", "approved"]);

/** Reads one property. Returns a refusal reason instead of a value when it is absent or not decided by a person. */
function decided(resource: Resource, key: string, explicitOnly: boolean): { value: unknown } | string {
  const tracked = resource.properties[key];
  if (!tracked || tracked.value === undefined || tracked.value === null)
    return `${key} has no value; Atlas does not choose one`;
  if (explicitOnly && !DECIDED.has(tracked.provenance.state))
    return `${key} is ${tracked.provenance.state}; it must be specified or approved by a person before Terraform is written`;
  return { value: tracked.value };
}

function asBoolean(raw: unknown, key: string): { value: boolean } | string {
  if (raw === true || raw === "true") return { value: true };
  if (raw === false || raw === "false") return { value: false };
  return `${key} must be true or false, got ${JSON.stringify(raw)}`;
}

function asInteger(raw: unknown, key: string, min: number, max: number): { value: number } | string {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < min || n > max)
    return `${key} must be a whole number from ${min} to ${max}, got ${JSON.stringify(raw)}`;
  return { value: n };
}

/** Terraform and AWS names cannot contain underscores in several places (S3, RDS); ids are `[a-z0-9_]`. */
const slug = (id: string) => id.replace(/_/g, "-");

/** `"${var.name_prefix}-<slug>"`: the one interpolation the generator itself writes (never IR text). */
const prefixed = (id: string, suffix = "") => `"\${var.name_prefix}-${slug(id)}${suffix}"`;

type Rendered = {
  blocks: string[][];
  outputs: Map<string, Attribute[]>;
  refusals: Refusal[];
  publicDatabases: string[];
};

function renderRds(model: ArchModel, out: Rendered) {
  const kindOf = new Map(model.resources.map((r) => [r.id, r]));
  const uses = relationshipsFrom(model, "uses", "aws.rds_postgres");
  const secured = relationshipsFrom(model, "secured_by", "aws.rds_postgres");

  for (const db of ofKind(model, "aws.rds_postgres")) {
    const reasons: string[] = [];
    const take = <T>(result: { value: T } | string): T | undefined => {
      if (typeof result === "string") {
        reasons.push(result);
        return undefined;
      }
      return result.value;
    };
    const prop = (key: string, explicitOnly = false) => {
      const r = decided(db, key, explicitOnly);
      return typeof r === "string" ? take(r) : r.value;
    };

    const engineVersion = prop("engine_version");
    if (engineVersion !== undefined && !/^\d{1,2}(\.\d{1,2})?$/.test(String(engineVersion)))
      reasons.push(`engine_version must look like 16 or 16.4, got ${JSON.stringify(engineVersion)}`);
    const instanceClass = prop("instance_class");
    if (instanceClass !== undefined && !/^db\.[a-z0-9-]+\.[a-z0-9]+$/.test(String(instanceClass)))
      reasons.push(`instance_class must look like db.t4g.medium, got ${JSON.stringify(instanceClass)}`);
    const storageRaw = prop("allocated_storage_gb");
    const storage =
      storageRaw === undefined ? undefined : take(asInteger(storageRaw, "allocated_storage_gb", 20, 65536));
    const backupRaw = prop("backup_retention_days");
    const backup =
      backupRaw === undefined ? undefined : take(asInteger(backupRaw, "backup_retention_days", 0, 35));
    const multiAzRaw = prop("multi_az");
    const multiAz = multiAzRaw === undefined ? undefined : take(asBoolean(multiAzRaw, "multi_az"));

    const encryptedRaw = prop("storage_encrypted", true);
    const encrypted =
      encryptedRaw === undefined ? undefined : take(asBoolean(encryptedRaw, "storage_encrypted"));
    if (encrypted === false)
      reasons.push(
        "storage_encrypted is false; Atlas does not write an unencrypted database. Set it to true",
      );
    const publicRaw = prop("publicly_accessible", true);
    const publicly = publicRaw === undefined ? undefined : take(asBoolean(publicRaw, "publicly_accessible"));

    const subnets = [
      ...new Set(
        uses.filter((r) => r.from === db.id && kindOf.get(r.to)?.kind === "aws.subnet").map((r) => r.to),
      ),
    ].sort(byText);
    if (subnets.length < 2)
      reasons.push(
        `a DB subnet group needs at least two subnets in different availability zones through \`uses\` relationships; found ${subnets.length}`,
      );
    const wrongVpc = subnets.filter((id) => kindOf.get(id)?.parentId !== db.parentId);
    if (wrongVpc.length)
      reasons.push(`subnets ${wrongVpc.join(", ")} are not in the same VPC as the database`);
    const zones = subnets.map((id) => kindOf.get(id)?.properties.availability_zone?.value);
    if (subnets.length >= 2 && (zones.some((z) => z === undefined) || new Set(zones).size < 2))
      reasons.push("the database subnets must have known, different availability zones");

    const groups = [
      ...new Set(
        secured
          .filter((r) => r.from === db.id && kindOf.get(r.to)?.kind === "aws.security_group")
          .map((r) => r.to),
      ),
    ].sort(byText);
    if (groups.length < 1)
      reasons.push(
        "no security group is attached through `secured_by`; Atlas does not fall back to the VPC default group",
      );
    const otherVpc = groups.filter((id) => kindOf.get(id)?.parentId !== db.parentId);
    if (otherVpc.length)
      reasons.push(`security groups ${otherVpc.join(", ")} are not in the same VPC as the database`);

    if (reasons.length) {
      for (const reason of reasons) out.refusals.push({ resourceId: db.id, reason });
      continue;
    }

    if (publicly === true) out.publicDatabases.push(db.id);
    out.blocks.push(
      block(
        `resource "aws_db_subnet_group" "${db.id}"`,
        alignedAttributes([
          ["name", prefixed(db.id)],
          ["subnet_ids", hclList(subnets.map((id) => networkRef("subnet_ids", id)))],
          ["tags", nameTag(db.id)],
        ]),
      ),
    );
    out.blocks.push(
      block(`resource "aws_db_instance" "${db.id}"`, [
        ...alignedAttributes([
          ["identifier", prefixed(db.id)],
          ["engine", hclString("postgres")],
          ["engine_version", hclString(String(engineVersion))],
          ["instance_class", hclString(String(instanceClass))],
          ["allocated_storage", String(storage)],
          ["multi_az", String(multiAz)],
          ["storage_encrypted", "true"],
          ["publicly_accessible", String(publicly)],
          ["backup_retention_period", String(backup)],
          ["db_subnet_group_name", ref("aws_db_subnet_group", db.id, "name")],
          ["vpc_security_group_ids", hclList(groups.map((id) => networkRef("security_group_ids", id)))],
          ["username", hclString(DB_MASTER_USERNAME)],
          ["manage_master_user_password", "true"],
          ["final_snapshot_identifier", prefixed(db.id, "-final")],
          ["tags", nameTag(db.id)],
        ]),
      ]),
    );
    out.outputs.get("db_instance_ids")!.push([db.id, ref("aws_db_instance", db.id)]);
    out.outputs.get("db_instance_endpoints")!.push([db.id, ref("aws_db_instance", db.id, "endpoint")]);
    out.outputs
      .get("db_master_secret_arns")!
      .push([db.id, ref("aws_db_instance", db.id, "master_user_secret[0].secret_arn")]);
  }
}

const SSE_ALGORITHMS: Record<string, string> = { "SSE-S3": "AES256", "SSE-KMS": "aws:kms" };

function renderS3(model: ArchModel, out: Rendered) {
  for (const bucket of ofKind(model, "aws.s3_bucket")) {
    const reasons: string[] = [];
    const get = (key: string, explicitOnly: boolean) => {
      const r = decided(bucket, key, explicitOnly);
      if (typeof r === "string") {
        reasons.push(r);
        return undefined;
      }
      return r.value;
    };

    const blockRaw = get("block_public_access", true);
    if (blockRaw !== undefined) {
      const parsed = asBoolean(blockRaw, "block_public_access");
      if (typeof parsed === "string") reasons.push(parsed);
      else if (!parsed.value)
        reasons.push(
          "block_public_access is false; Atlas does not write a bucket that can be made public. Set it to true",
        );
    }
    const encryption = get("encryption", true);
    const algorithm = encryption === undefined ? undefined : SSE_ALGORITHMS[String(encryption)];
    if (encryption !== undefined && algorithm === undefined)
      reasons.push(`encryption must be SSE-S3 or SSE-KMS, got ${JSON.stringify(encryption)}`);
    const versioningRaw = get("versioning", false);
    let versioning: boolean | undefined;
    if (versioningRaw !== undefined) {
      const parsed = asBoolean(versioningRaw, "versioning");
      if (typeof parsed === "string") reasons.push(parsed);
      else versioning = parsed.value;
    }

    if (reasons.length) {
      for (const reason of reasons) out.refusals.push({ resourceId: bucket.id, reason });
      continue;
    }

    out.blocks.push(
      block(
        `resource "aws_s3_bucket" "${bucket.id}"`,
        alignedAttributes([
          ["bucket_prefix", prefixed(bucket.id, "-")],
          ["tags", nameTag(bucket.id)],
        ]),
      ),
    );
    out.blocks.push(
      block(
        `resource "aws_s3_bucket_public_access_block" "${bucket.id}"`,
        alignedAttributes([
          ["bucket", ref("aws_s3_bucket", bucket.id)],
          ["block_public_acls", "true"],
          ["block_public_policy", "true"],
          ["ignore_public_acls", "true"],
          ["restrict_public_buckets", "true"],
        ]),
      ),
    );
    out.blocks.push(
      block(`resource "aws_s3_bucket_server_side_encryption_configuration" "${bucket.id}"`, [
        ...alignedAttributes([["bucket", ref("aws_s3_bucket", bucket.id)]]),
        "",
        ...block(
          "rule",
          block(
            "apply_server_side_encryption_by_default",
            alignedAttributes([["sse_algorithm", hclString(algorithm!)]]),
          ),
        ),
      ]),
    );
    if (versioning)
      out.blocks.push(
        block(`resource "aws_s3_bucket_versioning" "${bucket.id}"`, [
          ...alignedAttributes([["bucket", ref("aws_s3_bucket", bucket.id)]]),
          "",
          ...block("versioning_configuration", alignedAttributes([["status", hclString("Enabled")]])),
        ]),
      );
    out.outputs.get("s3_bucket_ids")!.push([bucket.id, ref("aws_s3_bucket", bucket.id)]);
    out.outputs.get("s3_bucket_arns")!.push([bucket.id, ref("aws_s3_bucket", bucket.id, "arn")]);
  }
}

const OUTPUTS: { name: string; description: string }[] = [
  { name: "db_instance_ids", description: "RDS PostgreSQL instance ids by Atlas resource id." },
  {
    name: "db_instance_endpoints",
    description: "RDS PostgreSQL endpoints (host:port) by Atlas resource id.",
  },
  {
    name: "db_master_secret_arns",
    description: "Secrets Manager ARNs of the managed master passwords by Atlas resource id.",
  },
  { name: "s3_bucket_ids", description: "S3 bucket names by Atlas resource id." },
  { name: "s3_bucket_arns", description: "S3 bucket ARNs by Atlas resource id." },
];

/**
 * Databases and object storage: RDS PostgreSQL (with its DB subnet group) and S3 buckets (with public access block,
 * encryption and optional versioning). Security-relevant values come only from properties a person specified or
 * approved; anything missing, inferred or unsafe is refused instead of defaulted. The output has not been validated
 * with `terraform validate` or planned against AWS.
 */
export const dataModule: TemplateModule = {
  name: "data",
  kinds: DATA_KINDS,
  relationships: DATA_RELATIONSHIPS,
  inputs: NETWORK_MODULE_INPUTS,
  render(model: ArchModel): RenderedModule {
    const out: Rendered = {
      blocks: [],
      outputs: new Map(OUTPUTS.map((o) => [o.name, [] as Attribute[]])),
      refusals: [],
      publicDatabases: [],
    };
    renderRds(model, out);
    renderS3(model, out);
    return {
      main: file(out.blocks),
      outputs: OUTPUTS.map((o) => ({ ...o, entries: out.outputs.get(o.name)! })),
      assumptions: [
        `RDS instances use the master user name \`${DB_MASTER_USERNAME}\` (the architecture has no property for it) and \`manage_master_user_password = true\`, so RDS creates and rotates the password in Secrets Manager. No password is written anywhere in this tree.`,
        "RDS storage encryption uses the AWS managed key (`aws/rds`) because the architecture names no KMS key. Each instance sets a final snapshot identifier so it can be destroyed, and sets no deletion protection because none was specified.",
        "S3 buckets use `bucket_prefix` (`<name_prefix>-<id>-`) because bucket names must be globally unique; names must be lowercase, so use a lowercase project and environment. `SSE-KMS` uses the AWS managed key (`aws/s3`). A bucket with versioning set to false gets no versioning resource.",
        "Every bucket gets all four S3 Block Public Access settings. A bucket that asks for public access is refused rather than written.",
        ...(out.publicDatabases.length
          ? [
              `WARNING: ${out.publicDatabases.join(", ")} will be reachable from the internet because publicly_accessible was explicitly specified as true. Confirm the security group rules and that this matches the client requirement.`,
            ]
          : []),
      ],
      refusals: out.refusals.sort((a, b) => byText(a.resourceId, b.resourceId) || byText(a.reason, b.reason)),
    };
  },
};
