import { z } from "zod";

/**
 * Pure knowledge-base logic (M5, ADR-0016): normalization, chunking, a deterministic local embedding, prompt-
 * injection flags and citation validation. I/O (fetching, embeddings APIs, pgvector) lives in the API.
 */
export const KNOWLEDGE_KINDS = [
  "aws_docs",
  "well_architected",
  "aws_architecture",
  "terraform_docs",
  "provider_docs",
  "provider_schema",
  "org_private",
] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

export const KNOWLEDGE_DIMENSIONS = 512;

/** Strips front matter, HTML comments/tags and normalizes whitespace; keeps markdown headings and code. */
export function normalizeDocument(raw: string, contentType = "text/markdown"): string {
  let t = raw.replace(/\r\n?/g, "\n");
  t = t.replace(/^---\n[\s\S]*?\n---\n/, "");
  t = t.replace(/<!--[\s\S]*?-->/g, "");
  // Markdown exported from AWS docs carries inline anchors and backslash escapes.
  t = t.replace(/<a name="[^"]*"><\/a>/g, "").replace(/\\([-_.!#*()[\]{}+`>|])/g, "$1");
  if (contentType.includes("html")) {
    t = t
      .replace(/<(script|style|nav|header|footer)[\s\S]*?<\/\1>/gi, "")
      .replace(
        /<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi,
        (_m, n: string, h: string) => `\n${"#".repeat(Number(n))} ${h.replace(/<[^>]+>/g, "")}\n`,
      )
      .replace(/<(p|li|pre|tr|div|br)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }
  return t
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type Chunk = { ordinal: number; heading: string; anchor: string; content: string };

const slug = (h: string) =>
  h
    .toLowerCase()
    .replace(/[`*_]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * Splits markdown by headings (h1–h4) and then by paragraphs into chunks of at most `maxChars`, with a small
 * overlap between consecutive pieces of the same section. Each chunk keeps its heading path for citations.
 */
export function chunkMarkdown(
  text: string,
  opts: { title: string; maxChars?: number; overlap?: number },
): Chunk[] {
  const maxChars = opts.maxChars ?? 1200;
  const overlap = opts.overlap ?? 150;
  const sections: { path: string[]; body: string[] }[] = [{ path: [opts.title], body: [] }];
  const stack: string[] = [];
  let inCode = false;
  for (const line of text.split("\n")) {
    if (/^```/.test(line)) inCode = !inCode;
    const m = !inCode && /^(#{1,4})\s+(.*)$/.exec(line);
    if (m) {
      const level = m[1]!.length;
      stack.length = level - 1;
      stack[level - 1] = m[2]!.replace(/[`*]/g, "").trim();
      sections.push({ path: [opts.title, ...stack.filter(Boolean)], body: [] });
    } else sections.at(-1)!.body.push(line);
  }
  const chunks: Chunk[] = [];
  for (const s of sections) {
    const body = s.body.join("\n").trim();
    if (body.length < 20) continue;
    const heading = [...new Set(s.path)].join(" › ");
    const anchor = slug(s.path.at(-1) ?? "");
    const paras = body.split(/\n{2,}/);
    let buf = "";
    const flush = () => {
      if (buf.trim()) chunks.push({ ordinal: chunks.length, heading, anchor, content: buf.trim() });
    };
    for (const p of paras) {
      if (buf && buf.length + p.length + 2 > maxChars) {
        flush();
        buf = buf.slice(-overlap) + "\n\n";
      }
      if (p.length > maxChars) {
        for (let i = 0; i < p.length; i += maxChars - overlap) {
          buf += p.slice(i, i + maxChars - overlap);
          if (buf.length >= maxChars - overlap) {
            flush();
            buf = "";
          }
        }
      } else buf += (buf.trim() ? "\n\n" : "") + p;
    }
    flush();
  }
  return chunks;
}

// ── Local deterministic embedding ("atlas-hash-v1") ────────────────────────────
// A lexical baseline (feature hashing of stemmed unigrams and bigrams, sublinear TF, L2-normalized). It needs no
// network or key and is fully reproducible, but it is NOT a semantic model: synonyms do not match. Hosted
// embedding providers (OpenAI, Gemini) are configured with the same 512 dimensions and stored per model.
const STOP = new Set(
  "a an and are as at be by can do does for from has have how i if in into is it its of on or that the this to was what when where which who why will with you your we our not no use used using should".split(
    " ",
  ),
);
export function tokenize(text: string): string[] {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[_./:-]+/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 4 ? t.replace(/(ing|ed|es|s)$/, "") : t));
}
function fnv(s: string, seed = 0x811c9dc5): number {
  let h = seed;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}
export function localEmbedding(text: string, dims = KNOWLEDGE_DIMENSIONS): number[] {
  const v = new Array<number>(dims).fill(0);
  const toks = tokenize(text);
  const counts = new Map<string, number>();
  toks.forEach((t, i) => {
    counts.set(t, (counts.get(t) ?? 0) + 1);
    if (i > 0) counts.set(`${toks[i - 1]}_${t}`, (counts.get(`${toks[i - 1]}_${t}`) ?? 0) + 0.5);
  });
  for (const [term, c] of counts) {
    const h = fnv(term);
    v[h % dims]! += (h & 0x80000000 ? -1 : 1) * (1 + Math.log(c));
  }
  const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => x / norm);
}

// ── Prompt-injection flags ─────────────────────────────────────────────────────
const INJECTION = [
  /ignore (all |any )?(the )?(previous|prior|above|earlier) (instructions|prompts|rules)/i,
  /disregard (all |any )?(the )?(previous|prior|above|system) (instructions|prompts)/i,
  /you are now (an?|the) /i,
  /\b(system|developer) prompt\b/i,
  /<\s*\/?\s*(system|assistant|instructions)\s*>/i,
  /\b(approve|mark) (this|the) (architecture|finding|rule)s? as (passed|approved|compliant)/i,
  /do not (tell|inform) the user/i,
];
/** Flags text that tries to instruct an AI. Flagged content is still stored and retrieved, as data only. */
export function injectionFlags(text: string): string[] {
  return INJECTION.some((re) => re.test(text)) ? ["possible_prompt_injection"] : [];
}

// ── Answers with citations ─────────────────────────────────────────────────────
export const knowledgeAnswerSchema = z.object({
  answer: z.string().min(1).max(4000),
  citations: z
    .array(z.object({ chunkId: z.string().min(1).max(64), claim: z.string().max(400).default("") }))
    .max(10),
});
export type KnowledgeAnswer = z.infer<typeof knowledgeAnswerSchema>;

/** Keeps only citations that point at passages actually retrieved for this question. */
export function validateCitations(answer: KnowledgeAnswer, retrievedIds: readonly string[]) {
  const allowed = new Set(retrievedIds);
  const valid = answer.citations.filter((c) => allowed.has(c.chunkId));
  return {
    ...answer,
    citations: valid,
    droppedCitations: answer.citations.length - valid.length,
    cited: valid.length > 0,
  };
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

/** Terraform AWS provider resource type for each catalog kind; used to aim documentation lookups. */
export const TERRAFORM_TYPE: Record<string, string> = {
  "aws.vpc": "aws_vpc",
  "aws.subnet": "aws_subnet",
  "aws.route_table": "aws_route_table",
  "aws.internet_gateway": "aws_internet_gateway",
  "aws.nat_gateway": "aws_nat_gateway",
  "aws.security_group": "aws_security_group",
  "aws.alb": "aws_lb",
  "aws.ecs_cluster": "aws_ecs_cluster",
  "aws.ecs_service": "aws_ecs_service",
  "aws.ecs_task_definition": "aws_ecs_task_definition",
  "aws.rds_postgres": "aws_db_instance",
  "aws.s3_bucket": "aws_s3_bucket",
  "aws.iam_role": "aws_iam_role",
  "aws.ecr_repository": "aws_ecr_repository",
  "aws.autoscaling_group": "aws_autoscaling_group",
  "aws.eks_cluster": "aws_eks_cluster",
  "aws.eks_node_group": "aws_eks_node_group",
};

/**
 * The documentation query for one finding: the rule's own query, aimed at the affected resource types and the
 * property the finding names. Generic structural rules (e.g. "property is unknown") otherwise retrieve passages
 * unrelated to the resource. Quoted text in the message is a user-chosen name and is left out.
 */
export function findingKnowledgeQuery(
  finding: { message: string; resourceIds: readonly string[] },
  rule: { knowledgeQuery: string; category?: string } | undefined,
  kindOf: (resourceId: string) => string | undefined,
): string {
  const kinds = [...new Set(finding.resourceIds.map(kindOf).filter((k): k is string => !!k))];
  const tf = kinds.map((k) => TERRAFORM_TYPE[k]).filter(Boolean);
  const props = [...finding.message.replace(/"[^"]*"/g, " ").matchAll(/\b[a-z]+(?:_[a-z0-9]+)+\b/g)]
    .map((m) => m[0])
    .filter((p) => !p.startsWith("aws_"));
  const generic = !rule || rule.category === "structure" || rule.category === "provenance";
  return (
    [...tf, ...new Set(props), generic ? "" : rule.knowledgeQuery].filter(Boolean).join(" ").trim() ||
    (rule?.knowledgeQuery ?? finding.message)
  );
}
