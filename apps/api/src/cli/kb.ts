/**
 * Knowledge-base operations (ADR-0016):
 *   npm run kb -w @atlas/api -- seed     register the platform library and queue ingestion
 *   npm run kb -w @atlas/api -- ingest   run the ingestion worker until the queue is empty (fetches live documents)
 *   npm run kb -w @atlas/api -- eval     Recall@5 / MRR on the golden set against the indexed library
 *   npm run kb -w @atlas/api -- eval --questions file.json   the same, on a question set written by someone else (RAG-03)
 *   npm run kb -w @atlas/api -- status   per-source status
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { NestFactory } from "@nestjs/core";
import { eq, isNull } from "drizzle-orm";
import { ingestionJobs, knowledgeSources, type AtlasDatabase } from "@atlas/db";
import { AppModule } from "../app.module";
import { DB } from "../database/database.module";
import { evaluateRetrieval, parseGoldenSet } from "../knowledge/eval/evaluate";
import { KnowledgeService } from "../knowledge/knowledge.service";

async function main() {
  process.env.ATLAS_KNOWLEDGE_WORKER = "off";
  const cmd = process.argv[2] ?? "status";
  const app = await NestFactory.createApplicationContext(AppModule.forRoot(), { logger: ["error", "warn"] });
  const kb = app.get(KnowledgeService);
  const db = app.get<AtlasDatabase>(DB);
  if (cmd === "seed") console.log(await kb.seedPlatform());
  if (cmd === "ingest") {
    for (let round = 0; round < 4; round++) {
      const n = await kb.runUntilIdle(500);
      const waiting = await db.select().from(ingestionJobs).where(eq(ingestionJobs.status, "queued"));
      console.log(`round ${round + 1}: processed ${n} job(s); ${waiting.length} waiting to retry`);
      if (!waiting.length) break;
      await new Promise((r) => setTimeout(r, Math.min(20_000, 5000 * 2 ** round)));
    }
  }
  if (cmd === "status" || cmd === "ingest") {
    const rows = await db.select().from(knowledgeSources).where(isNull(knowledgeSources.organizationId));
    for (const r of rows.sort((a, b) => a.documentId.localeCompare(b.documentId)))
      console.log(
        `${r.status.padEnd(9)} ${String(r.chunkCount).padStart(4)} chunks  ${r.documentId}${r.lastError ? `  — ${r.lastError}` : ""}`,
      );
    const ready = rows.filter((r) => r.status === "ready");
    console.log(
      `\n${ready.length}/${rows.length} sources ready, ${ready.reduce((n, r) => n + r.chunkCount, 0)} chunks`,
    );
  }
  if (cmd === "eval") {
    const tenant = {
      organizationId: randomUUID(),
      organizationSlug: "eval",
      organizationName: "eval",
      organizationKind: "PERSONAL",
      role: "VIEWER",
      planKey: "community",
    } as never;
    const flag = process.argv.indexOf("--questions");
    const file = flag >= 0 ? process.argv[flag + 1] : undefined;
    if (flag >= 0 && !file) throw new Error("--questions needs a file path");
    // An external set must be large enough to mean something; the built-in set keeps its own size.
    const set = file ? parseGoldenSet(JSON.parse(readFileSync(file, "utf8")), 30) : undefined;
    const r = await evaluateRetrieval(kb, tenant, set);
    console.log(
      JSON.stringify(
        {
          model: r.model,
          k: r.k,
          recallAtK: r.recallAtK,
          recalled: r.recalled,
          total: r.total,
          mrr: Number(r.mrr.toFixed(3)),
          misses: r.misses,
        },
        null,
        2,
      ),
    );
  }
  await app.close();
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
