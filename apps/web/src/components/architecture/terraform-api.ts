/** Client for the Terraform endpoints of the NestJS API. Refusals keep their blockers, so they are a result, not a throw. */
import { ApiError } from "../requirements/api";

export type TerraformFile = { path: string; bytes: number; sha256: string; content: string };

export type TerraformBundle = {
  version: number;
  generatorVersion: string;
  terraformValidated: false;
  validationNotice: string;
  bundleSha256: string;
  files: TerraformFile[];
};

/** Blockers as the domain generator reports them; `items` and `findings` vary by code and are rendered generically. */
export type TerraformBlocker = {
  code: string;
  message: string;
  findings?: { id: string; ruleId: string; resourceIds: string[]; message: string }[];
  items?: Record<string, string>[];
};

export type TerraformRefusal = {
  version: number;
  status: number;
  message: string;
  generatorVersion?: string;
  blockers: TerraformBlocker[];
};

export type TerraformResult =
  { ok: true; bundle: TerraformBundle } | { ok: false; refusal: TerraformRefusal };

export const terraformApi = (org: string, project: string) => {
  const root = (v: number) =>
    `/api/v1/orgs/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/architecture/versions/${v}/terraform`;

  async function request(v: number, init?: RequestInit): Promise<TerraformResult> {
    const res = await fetch(root(v), {
      ...init,
      headers: { "content-type": "application/json", ...init?.headers },
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { ok: true, bundle: body as TerraformBundle };
    if ((res.status === 409 || res.status === 422) && Array.isArray(body?.blockers))
      return {
        ok: false,
        refusal: {
          version: v,
          status: res.status,
          message: String(body.message ?? "Terraform was not generated."),
          generatorVersion: typeof body.generatorVersion === "string" ? body.generatorVersion : undefined,
          blockers: body.blockers as TerraformBlocker[],
        },
      };
    const msg =
      typeof body?.message === "string"
        ? body.message
        : res.status === 403
          ? "You don’t have permission to do that."
          : res.status === 404
            ? "Not found."
            : "The Atlas API is unavailable. Try again in a moment.";
    throw new ApiError(res.status, msg, body?.code);
  }

  return {
    files: (v: number) => request(v),
    generate: (v: number) => request(v, { method: "POST", body: "{}" }),
    archiveUrl: (v: number) => `${root(v)}/archive.zip`,
  };
};
