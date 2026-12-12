import type { Response } from "express";

/**
 * Server-Sent Events writer for one response. Headers are sent lazily, on the first event, so an error that
 * happens before anything was streamed (validation, permissions, a missing provider) can still be answered with
 * the normal JSON error and status code by Nest's exception filters.
 *
 * `no-transform` and X-Accel-Buffering keep compression and reverse proxies from holding events back.
 */
export class SseWriter {
  private started = false;
  private heartbeat: NodeJS.Timeout | undefined;

  constructor(
    private readonly res: Response,
    private readonly heartbeatMs = 15_000,
  ) {}

  get hasStarted() {
    return this.started;
  }

  private start() {
    if (this.started) return;
    this.started = true;
    this.res.status(200);
    this.res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    this.res.setHeader("Cache-Control", "no-cache, no-transform");
    this.res.setHeader("Connection", "keep-alive");
    this.res.setHeader("X-Accel-Buffering", "no");
    this.res.flushHeaders();
    // A comment line every few seconds keeps idle connections open through proxies.
    this.heartbeat = setInterval(() => this.comment("keep-alive"), this.heartbeatMs);
    this.heartbeat.unref();
  }

  private get writable() {
    return !this.res.writableEnded && !this.res.destroyed;
  }

  send(event: string, data: unknown) {
    this.start();
    // JSON.stringify never emits a raw newline, so one `data:` line is always enough.
    if (this.writable) this.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  comment(text: string) {
    if (this.started && this.writable) this.res.write(`: ${text}\n\n`);
  }

  end() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.started && this.writable) this.res.end();
  }
}
