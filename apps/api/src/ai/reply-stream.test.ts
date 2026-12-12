import { describe, expect, it } from "vitest";
import { ReplyStreamExtractor } from "./reply-stream";

function run(json: string, split: number | "chars" = json.length) {
  const x = new ReplyStreamExtractor();
  const pieces: string[] = [];
  if (split === "chars") for (const c of json) pieces.push(x.push(c));
  else {
    pieces.push(x.push(json.slice(0, split)));
    pieces.push(x.push(json.slice(split)));
  }
  return { x, text: pieces.join(""), pieces };
}

const doc = (reply: string, rest = ',"updates":[],"questions":[]') =>
  `{"reply":${JSON.stringify(reply)}${rest}}`;

describe("ReplyStreamExtractor", () => {
  it("extracts the reply and nothing else", () => {
    const { x, text } = run(doc("Thanks, I understood an online store."));
    expect(text).toBe("Thanks, I understood an online store.");
    expect(x.done).toBe(true);
  });

  it("decodes every JSON escape", () => {
    const reply = 'Line 1\nLine 2\t"quoted" back\\slash / slash \u0007 bell';
    expect(run(doc(reply)).text).toBe(reply);
  });

  it("decodes \\u escapes, including a surrogate pair, however the stream is split", () => {
    const wire = String.raw`{"reply":"café 😀 ok"}`;
    for (let i = 0; i <= wire.length; i++) expect(run(wire, i).text, `split at ${i}`).toBe("café 😀 ok");
    expect(run(wire, "chars").text).toBe("café 😀 ok");
  });

  it("handles raw non-ASCII text (Arabic, emoji) split at every position", () => {
    const reply = "تمام، فهمت إنك عايز متجر إلكتروني 🛒";
    const wire = doc(reply);
    for (let i = 0; i <= wire.length; i++) {
      if (i > 0 && i < wire.length && /[\ud800-\udbff]/.test(wire[i - 1]!)) continue; // never splits a code point
      expect(run(wire, i).text, `split at ${i}`).toBe(reply);
    }
  });

  it("emits progressively, never more than has arrived", () => {
    const { pieces } = run(doc("abcdef"), "chars");
    expect(pieces.join("")).toBe("abcdef");
    expect(pieces.filter(Boolean).length).toBeGreaterThan(1);
  });

  it("waits for a split escape instead of emitting garbage", () => {
    const x = new ReplyStreamExtractor();
    expect(x.push('{"reply":"a\\')).toBe("a");
    expect(x.push("n")).toBe("\n");
    expect(x.push("\\u00")).toBe("");
    expect(x.push('41"}')).toBe("A");
  });

  it("stops at the closing quote and ignores later fields", () => {
    const { x, text } = run(doc("done", ',"updates":[{"path":"a","reply":"not me"}],"questions":[]'));
    expect(text).toBe("done");
    expect(x.done).toBe(true);
    expect(x.push('{"reply":"again"}')).toBe("");
  });

  it("only reads the top-level reply key, not a nested one", () => {
    const wire = '{"updates":[{"reply":"nested"}],"meta":{"reply":"also nested"},"reply":"top"}';
    expect(run(wire).text).toBe("top");
  });

  it("finds reply when it is not the first field", () => {
    expect(run('{"updates":[],"reply":"late","questions":[]}').text).toBe("late");
  });

  it("does not mistake a reply-looking VALUE for the key", () => {
    expect(run('{"note":"reply","reply":"real"}').text).toBe("real");
  });

  it("ignores a code fence or preamble before the JSON", () => {
    expect(run('```json\n{"reply":"fenced"}\n```').text).toBe("fenced");
  });

  it("returns an empty string when there is no reply", () => {
    const { x, text } = run('{"updates":[],"questions":[]}');
    expect(text).toBe("");
    expect(x.done).toBe(false);
  });

  it("exposes the text so far", () => {
    const x = new ReplyStreamExtractor();
    x.push('{"reply":"par');
    expect(x.text).toBe("par");
    x.push('tial"');
    expect(x.text).toBe("partial");
  });

  it("replaces a lone surrogate with the replacement character", () => {
    expect(run(String.raw`{"reply":"a\ud83dz"}`).text).toBe("a�z");
  });
});
