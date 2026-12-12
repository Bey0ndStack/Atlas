/**
 * Minimal Server-Sent Events parser (WHATWG HTML §9.2). Feed it text as it arrives; it returns the complete events
 * and keeps any partial line or event for the next chunk. Handles \n, \r\n and \r line endings, multi-line `data`,
 * comments (lines starting with ":") and chunk boundaries that fall anywhere, including inside a UTF-8 character
 * (decode with TextDecoder `stream: true` before calling push).
 */
export type SseEvent = { event: string; data: string; id?: string };

export class SseParser {
  private buffer = "";
  private event = "";
  private data: string[] = [];
  private id: string | undefined;
  /** A trailing "\r" may be half of "\r\n"; wait for the next chunk before treating the line as complete. */
  private pendingCr = false;

  push(chunk: string): SseEvent[] {
    const out: SseEvent[] = [];
    let text = this.buffer + chunk;
    this.buffer = "";
    if (this.pendingCr && text.startsWith("\n")) text = text.slice(1);
    this.pendingCr = false;

    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c !== "\n" && c !== "\r") continue;
      const line = text.slice(start, i);
      if (c === "\r") {
        if (text[i + 1] === "\n") i++;
        else if (i === text.length - 1) this.pendingCr = true;
      }
      start = i + 1;
      const ev = this.line(line);
      if (ev) out.push(ev);
    }
    this.buffer = text.slice(start);
    return out;
  }

  private line(line: string): SseEvent | null {
    if (line === "") {
      if (!this.data.length && !this.event) return null;
      const ev: SseEvent = { event: this.event || "message", data: this.data.join("\n") };
      if (this.id !== undefined) ev.id = this.id;
      this.event = "";
      this.data = [];
      return ev;
    }
    if (line.startsWith(":")) return null;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") this.event = value;
    else if (field === "data") this.data.push(value);
    else if (field === "id") this.id = value;
    return null;
  }
}

/** Reads a fetch response body as SSE events. Stops cleanly when the stream ends. */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const ev of parser.push(decoder.decode(value, { stream: true }))) yield ev;
    }
    for (const ev of parser.push(decoder.decode() + "\n\n")) yield ev;
  } finally {
    reader.releaseLock();
  }
}
