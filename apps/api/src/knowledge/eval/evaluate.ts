import golden from "./golden.json";
import type { KnowledgeService } from "../knowledge.service";
import type { ApiTenant } from "../../common/request";

export type EvalResult = {
  k: number;
  total: number;
  recalled: number;
  recallAtK: number;
  mrr: number;
  misses: { q: string; expect: string[]; got: string[] }[];
  model: string | null;
};

export type GoldenSet = { k: number; questions: { q: string; expect: string[] }[] };

/**
 * Validates a question set supplied from outside the repository (RAG-03). Independent evidence needs questions
 * written by someone who did not build the corpus or the embedder, so the set is data, not code, and a malformed
 * file fails loudly instead of being scored as if it were valid.
 */
export function parseGoldenSet(input: unknown, minQuestions = 1): GoldenSet {
  const fail = (why: string): never => {
    throw new Error(`Invalid question set: ${why}`);
  };
  if (!input || typeof input !== "object") return fail("expected a JSON object");
  const { k, questions } = input as { k?: unknown; questions?: unknown };
  const kk = k === undefined ? 5 : k;
  if (typeof kk !== "number" || !Number.isInteger(kk) || kk < 1 || kk > 25)
    return fail("k must be an integer from 1 to 25");
  if (!Array.isArray(questions)) return fail("questions must be an array");
  if (questions.length < minQuestions)
    return fail(`needs at least ${minQuestions} questions, got ${questions.length}`);
  const seen = new Set<string>();
  const parsed = questions.map((item, i) => {
    const { q, expect } = (item ?? {}) as { q?: unknown; expect?: unknown };
    if (typeof q !== "string" || q.trim().length < 8)
      return fail(`question ${i + 1} needs text of at least 8 characters`);
    if (!Array.isArray(expect) || !expect.length || expect.some((e) => typeof e !== "string" || !e))
      return fail(`question ${i + 1} needs a non-empty list of expected document ids`);
    if (seen.has(q.trim().toLowerCase())) return fail(`question ${i + 1} is a duplicate`);
    seen.add(q.trim().toLowerCase());
    return { q: q.trim(), expect: expect as string[] };
  });
  return { k: kk, questions: parsed };
}

/** Recall@k over a question set: a question is recalled when an expected document is among the top-k passages. */
export async function evaluateRetrieval(
  service: KnowledgeService,
  tenant: ApiTenant,
  set: GoldenSet = golden,
): Promise<EvalResult> {
  const k = set.k;
  let recalled = 0;
  let rr = 0;
  let model: string | null = null;
  const misses: EvalResult["misses"] = [];
  for (const item of set.questions) {
    const res = await service.search(tenant, item.q, { limit: k });
    model = res.model;
    const got = res.hits.map((h) => h.source.documentId);
    const rank = got.findIndex((d) => item.expect.includes(d));
    if (rank >= 0) {
      recalled++;
      rr += 1 / (rank + 1);
    } else misses.push({ q: item.q, expect: item.expect, got: [...new Set(got)] });
  }
  const total = set.questions.length;
  return { k, total, recalled, recallAtK: recalled / total, mrr: rr / total, misses, model };
}
