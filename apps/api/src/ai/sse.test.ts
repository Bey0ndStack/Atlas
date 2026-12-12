import { describe, expect, it } from "vitest";
import { readSse, SseParser } from "./sse";

const WIRE =
  'event: message_start\ndata: {"a":1}\n\n: ping\n\nevent: delta\ndata: {"t":"x"}\ndata: second line\n\ndata: bare\n\n';
const EXPECTED = [
  { event: "message_start", data: '{"a":1}' },
  { event: "delta", data: '{"t":"x"}\nsecond line' },
  { event: "message", data: "bare" },
];

describe("SseParser", () => {
  it("parses named events, comments, multi-line data and the default event name", () => {
    expect(new SseParser().push(WIRE)).toEqual(EXPECTED);
  });

  it("gives the same events wherever the chunks are split", () => {
    for (let i = 0; i <= WIRE.length; i++) {
      const p = new SseParser();
      const got = [...p.push(WIRE.slice(0, i)), ...p.push(WIRE.slice(i))];
      expect(got, `split at ${i}`).toEqual(EXPECTED);
    }
  });

  it("gives the same events one character at a time", () => {
    const p = new SseParser();
    const got = [...WIRE].flatMap((c) => p.push(c));
    expect(got).toEqual(EXPECTED);
  });

  it("accepts CRLF and bare CR line endings, including a CRLF split between chunks", () => {
    const crlf = WIRE.replace(/\n/g, "\r\n");
    expect(new SseParser().push(crlf)).toEqual(EXPECTED);
    for (let i = 0; i <= crlf.length; i++) {
      const p = new SseParser();
      expect([...p.push(crlf.slice(0, i)), ...p.push(crlf.slice(i))], `split at ${i}`).toEqual(EXPECTED);
    }
    expect(new SseParser().push("data: a\r\rdata: b\r\r")).toEqual([
      { event: "message", data: "a" },
      { event: "message", data: "b" },
    ]);
  });

  it("holds an unfinished event until its blank line arrives", () => {
    const p = new SseParser();
    expect(p.push("event: x\ndata: partial")).toEqual([]);
    expect(p.push("ly\n")).toEqual([]);
    expect(p.push("\n")).toEqual([{ event: "x", data: "partially" }]);
  });

  it("keeps a colon inside the data value", () => {
    expect(new SseParser().push('data: {"k":"a:b"}\n\n')).toEqual([
      { event: "message", data: '{"k":"a:b"}' },
    ]);
  });
});

describe("readSse", () => {
  it("decodes a byte stream whose chunks split a multi-byte character", async () => {
    const bytes = new TextEncoder().encode('event: d\ndata: {"t":"مرحبا 😀"}\n\n');
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        // Split inside a character on purpose: one byte at a time.
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    });
    const events = [];
    for await (const e of readSse(body)) events.push(e);
    expect(events).toEqual([{ event: "d", data: '{"t":"مرحبا 😀"}' }]);
  });

  it("flushes a final event that has no trailing blank line", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode("event: last\ndata: 1"));
        c.close();
      },
    });
    const events = [];
    for await (const e of readSse(body)) events.push(e);
    expect(events).toEqual([{ event: "last", data: "1" }]);
  });
});
