import { createHash } from "node:crypto";
import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { activityEvents, type AtlasDatabase } from "@atlas/db";
import { generateTerraform, type Blocker, type GeneratedFile } from "@atlas/domain";
import type { ApiTenant, ApiUser } from "../common/request";
import { DB } from "../database/database.module";
import { ArchitectureService } from "./architecture.service";
import { createZip } from "./zip";

/** Shown by every surface that lists these files: nothing here has been run through the Terraform CLI. */
export const VALIDATION_NOTICE = "Not validated by terraform validate yet";

export type TerraformFileInfo = { path: string; bytes: number; sha256: string; content: string };
export type TerraformBundle = {
  version: number;
  generatorVersion: string;
  /** Always false in this slice. Generation never runs the Terraform CLI (docs/TERRAFORM_GENERATION.md). */
  terraformValidated: false;
  validationNotice: typeof VALIDATION_NOTICE;
  /** Hash over the sorted path and content pairs; identical architecture and generator give an identical value. */
  bundleSha256: string;
  files: TerraformFileInfo[];
};

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/**
 * Terraform generation for an approved architecture version (TF-01). The generator is pure and deterministic, so the
 * tree is derived from the stored version on every call instead of being stored a second time; the audit event
 * records the bundle hash so a later download can be matched to what was generated.
 */
@Injectable()
export class TerraformService {
  constructor(
    @Inject(DB) private readonly db: AtlasDatabase,
    private readonly architecture: ArchitectureService,
  ) {}

  private async run(tenant: ApiTenant, slug: string, v: number) {
    const p = await this.architecture.project(tenant, slug);
    const row = await this.architecture.version(tenant, p.id, v);
    const result = generateTerraform({
      ir: row.ir,
      // Approval is the version's stored status; the generator revalidates findings against current requirements and
      // organization rules, so a blocking finding that appeared after approval still refuses generation.
      approved: row.status === "approved",
      validation: await this.architecture.validationOptions(tenant, p.id),
    });
    return { p, row, result };
  }

  private refuse(version: number, generatorVersion: string, blockers: Blocker[]): never {
    // A missing approval is a state conflict; every other blocker is content the request cannot be processed with.
    const notApproved = blockers.some((b) => b.code === "not_approved");
    throw new HttpException(
      {
        code: "terraform_refused",
        message: notApproved
          ? `Approve architecture v${version} before generating Terraform.`
          : `Terraform was not generated for v${version}: ${blockers.length} blocker${blockers.length === 1 ? "" : "s"} must be resolved first.`,
        version,
        generatorVersion,
        blockers,
      },
      notApproved ? HttpStatus.CONFLICT : HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }

  private bundle(version: number, generatorVersion: string, files: GeneratedFile[]): TerraformBundle {
    const sorted = [...files].sort((a, b) => byCodeUnit(a.path, b.path));
    const bundleSha256 = sha256(sorted.map((f) => `${f.path}\0${sha256(f.content)}\n`).join(""));
    return {
      version,
      generatorVersion,
      terraformValidated: false,
      validationNotice: VALIDATION_NOTICE,
      bundleSha256,
      files: sorted.map((f) => ({
        path: f.path,
        bytes: Buffer.byteLength(f.content, "utf8"),
        sha256: sha256(f.content),
        content: f.content,
      })),
    };
  }

  /** POST: generate, record an audit event either way, and return the tree or refuse with the blockers. */
  async generate(tenant: ApiTenant, user: ApiUser, slug: string, v: number): Promise<TerraformBundle> {
    const { p, result } = await this.run(tenant, slug, v);
    await this.architecture.assertWritable(p);
    if (!result.ok) {
      await this.audit(tenant, user, p.id, "architecture.terraform_refused", {
        version: v,
        generatorVersion: result.generatorVersion,
        blockerCodes: result.blockers.map((b) => b.code),
      });
      this.refuse(v, result.generatorVersion, result.blockers);
    }
    const bundle = this.bundle(v, result.generatorVersion, result.files);
    await this.audit(tenant, user, p.id, "architecture.terraform_generated", {
      version: v,
      generatorVersion: bundle.generatorVersion,
      fileCount: bundle.files.length,
      bundleSha256: bundle.bundleSha256,
      terraformValidated: false,
    });
    return bundle;
  }

  /** GET: the files for an approved version, regenerated deterministically. Refuses exactly as POST does. */
  async files(tenant: ApiTenant, slug: string, v: number): Promise<TerraformBundle> {
    const { result } = await this.run(tenant, slug, v);
    if (!result.ok) this.refuse(v, result.generatorVersion, result.blockers);
    return this.bundle(v, result.generatorVersion, result.files);
  }

  /** GET: the tree as a byte-stable ZIP. */
  async archive(tenant: ApiTenant, user: ApiUser, slug: string, v: number) {
    const bundle = await this.files(tenant, slug, v);
    const p = await this.architecture.project(tenant, slug);
    await this.audit(tenant, user, p.id, "architecture.terraform_downloaded", {
      version: v,
      bundleSha256: bundle.bundleSha256,
    });
    return {
      fileName: `${slug}-terraform-v${v}.zip`,
      data: createZip(bundle.files.map((f) => ({ path: f.path, content: f.content }))),
    };
  }

  private async audit(
    tenant: ApiTenant,
    user: ApiUser,
    projectId: string,
    action: string,
    metadata: Record<string, unknown>,
  ) {
    await this.db.insert(activityEvents).values({
      organizationId: tenant.organizationId,
      projectId,
      actorUserId: user.id,
      action,
      metadata,
    });
  }
}
