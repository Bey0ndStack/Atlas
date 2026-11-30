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

/** Recall@k over the golden set: a question is recalled when an expected document is among the top-k passages. */
export async function evaluateRetrieval(service: KnowledgeService, tenant: ApiTenant): Promise<EvalResult> {
  const k = golden.k;
  let recalled = 0;
  let rr = 0;
  let model: string | null = null;
  const misses: EvalResult["misses"] = [];
  for (const item of golden.questions) {
    const res = await service.search(tenant, item.q, { limit: k });
    model = res.model;
    const got = res.hits.map((h) => h.source.documentId);
    const rank = got.findIndex((d) => item.expect.includes(d));
    if (rank >= 0) {
      recalled++;
      rr += 1 / (rank + 1);
    } else misses.push({ q: item.q, expect: item.expect, got: [...new Set(got)] });
  }
  const total = golden.questions.length;
  return { k, total, recalled, recallAtK: recalled / total, mrr: rr / total, misses, model };
}
