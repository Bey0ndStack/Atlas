/**
 * Pulls the human-readable `reply` string out of a structured JSON answer while the model is still writing it.
 *
 * The analyst answers with one JSON object whose first field is `reply`. The server forwards the raw text pieces
 * here; this class decodes the JSON string escapes as they arrive and returns only the newly completed reply
 * characters, so the browser can show the answer being written. It is display-only: what gets stored is the
 * fully validated object after the stream ends (AI-02), never this text.
 *
 * Works on a single pass over the characters, in constant memory per chunk:
 *  - only the top-level key named `reply` is read; nested keys with the same name are ignored
 *  - text before the first "{" (a code fence, a preamble) is ignored
 *  - an escape (\n, \", \uXXXX, a surrogate pair) split across two chunks is held until it is complete
 */
export class ReplyStreamExtractor {
  private depth = 0;
  private inString = false;
  private escape = false;
  private unicode: string | null = null;
  private highSurrogate: string | null = null;
  /** Text of the string token being read (only kept while it can still be a top-level key). */
  private token = "";
  private keepToken = false;
  /** At depth 1: true after "{" or "," (a key is expected), false after ":" (a value is expected). */
  private expectKey = false;
  private lastKey: string | null = null;
  private inReply = false;
  private finished = false;
  private emitted = "";

  /** Everything decoded so far. */
  get text(): string {
    return this.emitted;
  }
  /** True once the closing quote of `reply` has been seen. */
  get done(): boolean {
    return this.finished;
  }

  /** Feeds a raw chunk; returns the reply text that became available because of it ("" if none). */
  push(chunk: string): string {
    let out = "";
    for (const ch of chunk) {
      if (this.finished) break;
      if (this.inString) out += this.inStringChar(ch);
      else this.outsideChar(ch);
    }
    this.emitted += out;
    return out;
  }

  private outsideChar(ch: string) {
    switch (ch) {
      case "{":
        this.depth++;
        if (this.depth === 1) this.expectKey = true;
        break;
      case "[":
        this.depth++;
        break;
      case "}":
      case "]":
        this.depth = Math.max(0, this.depth - 1);
        break;
      case ",":
        if (this.depth === 1) {
          this.expectKey = true;
          this.lastKey = null;
        }
        break;
      case ":":
        if (this.depth === 1) this.expectKey = false;
        break;
      case '"': {
        this.inString = true;
        this.escape = false;
        this.token = "";
        const isTopLevelKey = this.depth === 1 && this.expectKey;
        const isReplyValue = this.depth === 1 && !this.expectKey && this.lastKey === "reply";
        this.keepToken = isTopLevelKey;
        this.inReply = isReplyValue;
        break;
      }
      default:
        break;
    }
  }

  private inStringChar(ch: string): string {
    // \uXXXX in progress
    if (this.unicode !== null) {
      this.unicode += ch;
      if (this.unicode.length < 4) return "";
      const code = Number.parseInt(this.unicode, 16);
      this.unicode = null;
      if (Number.isNaN(code)) return "";
      return this.emitCodeUnit(String.fromCharCode(code));
    }
    if (this.escape) {
      this.escape = false;
      switch (ch) {
        case "n":
          return this.emitCodeUnit("\n");
        case "t":
          return this.emitCodeUnit("\t");
        case "r":
          return this.emitCodeUnit("\r");
        case "b":
          return this.emitCodeUnit("\b");
        case "f":
          return this.emitCodeUnit("\f");
        case "u":
          this.unicode = "";
          return "";
        default:
          return this.emitCodeUnit(ch); // \" \\ \/ and anything unknown: the character itself
      }
    }
    if (ch === "\\") {
      this.escape = true;
      return "";
    }
    if (ch === '"') {
      this.inString = false;
      if (this.keepToken) this.lastKey = this.token;
      if (this.inReply) {
        this.finished = true;
        this.inReply = false;
        const lone = this.highSurrogate;
        this.highSurrogate = null;
        return lone ?? "";
      }
      this.keepToken = false;
      return "";
    }
    return this.emitCodeUnit(ch);
  }

  /** Routes a decoded code unit to the key buffer or the reply output, pairing UTF-16 surrogates. */
  private emitCodeUnit(unit: string): string {
    if (this.keepToken) {
      this.token += unit;
      return "";
    }
    if (!this.inReply) return "";
    const code = unit.charCodeAt(0);
    const isHigh = unit.length === 1 && code >= 0xd800 && code <= 0xdbff;
    if (this.highSurrogate !== null) {
      const high = this.highSurrogate;
      this.highSurrogate = null;
      if (unit.length === 1 && code >= 0xdc00 && code <= 0xdfff) return high + unit;
      // A lone high surrogate: emit it as the replacement character so consumers never see invalid text.
      return "�" + (isHigh ? this.holdHigh(unit) : unit);
    }
    if (isHigh) return this.holdHigh(unit);
    return unit;
  }
  private holdHigh(unit: string): string {
    this.highSurrogate = unit;
    return "";
  }
}
