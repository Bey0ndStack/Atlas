/**
 * Controlled document fetching for ingestion (ADR-0016): HTTPS only, an explicit host/path allowlist, no
 * redirects, a timeout and a size cap. Prevents the ingestion worker from being used to reach internal services.
 */
export class FetchError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

export const ALLOWED_SOURCES: { host: string; pathPrefix: string; label: string }[] = [
  {
    host: "raw.githubusercontent.com",
    pathPrefix: "/hashicorp/terraform-provider-aws/",
    label: "Terraform AWS provider docs (GitHub)",
  },
  {
    host: "raw.githubusercontent.com",
    pathPrefix: "/awsdocs/",
    label: "AWS documentation (awsdocs on GitHub)",
  },
  { host: "docs.aws.amazon.com", pathPrefix: "/", label: "AWS documentation" },
  { host: "developer.hashicorp.com", pathPrefix: "/terraform/", label: "Terraform documentation" },
  {
    host: "registry.terraform.io",
    pathPrefix: "/providers/hashicorp/aws/",
    label: "Terraform Registry (AWS provider)",
  },
];

export function checkSourceUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError("Not a valid URL.", false);
  }
  if (url.protocol !== "https:") throw new FetchError("Only https URLs can be ingested.", false);
  if (url.username || url.password || url.port)
    throw new FetchError("URLs with credentials or ports are not allowed.", false);
  if (!ALLOWED_SOURCES.some((a) => a.host === url.hostname && url.pathname.startsWith(a.pathPrefix)))
    throw new FetchError(`${url.hostname} is not an allowed documentation source.`, false);
  return url;
}

export type FetchedDocument = { text: string; contentType: string };
export type DocumentFetcher = (url: string) => Promise<FetchedDocument>;

const MAX_BYTES = 2_000_000;

export function httpFetcher(fetchImpl: typeof fetch = fetch): DocumentFetcher {
  return async (raw) => {
    const url = checkSourceUrl(raw);
    let res: Response;
    try {
      res = await fetchImpl(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(20_000),
        headers: { accept: "text/markdown, text/plain, text/html" },
      });
    } catch (e) {
      throw new FetchError(`Could not reach ${url.hostname}: ${(e as Error).message}`, true);
    }
    if (res.status >= 300 && res.status < 400)
      throw new FetchError(`${url.hostname} redirected; redirects are not followed.`, false);
    if (res.status === 404) throw new FetchError("The document was not found (HTTP 404).", false);
    if (!res.ok)
      throw new FetchError(
        `HTTP ${res.status} from ${url.hostname}.`,
        res.status >= 500 || res.status === 429,
      );
    const contentType = res.headers.get("content-type") ?? "text/plain";
    if (!/text\/(markdown|plain|html)|application\/xhtml/.test(contentType))
      throw new FetchError(`Unsupported content type ${contentType}.`, false);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new FetchError("The document is larger than 2 MB.", false);
    return {
      text,
      contentType:
        url.pathname.endsWith(".md") || url.pathname.endsWith(".markdown") ? "text/markdown" : contentType,
    };
  };
}
