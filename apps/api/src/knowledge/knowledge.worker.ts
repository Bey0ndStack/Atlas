import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from "@nestjs/common";
import { KnowledgeService } from "./knowledge.service";

/**
 * In-process ingestion worker (ADR-0016). Polls the durable `ingestion_jobs` table; jobs are claimed with
 * FOR UPDATE SKIP LOCKED, so several API instances can run workers safely. Disabled with
 * ATLAS_KNOWLEDGE_WORKER=off and in tests (tests drive `runUntilIdle` directly).
 */
@Injectable()
export class KnowledgeWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger("KnowledgeWorker");
  private timer: NodeJS.Timeout | null = null;
  private busy = false;

  constructor(private readonly knowledge: KnowledgeService) {}

  onApplicationBootstrap() {
    if (process.env.ATLAS_KNOWLEDGE_WORKER === "off" || process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => void this.tick(), Number(process.env.ATLAS_KNOWLEDGE_POLL_MS ?? 2000));
    this.log.log("ingestion worker started");
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.knowledge.runUntilIdle(20);
    } catch (e) {
      this.log.error(`worker tick failed: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
  }
}
