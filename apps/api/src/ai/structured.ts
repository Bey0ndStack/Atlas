import { z } from "zod";
import {
  LlmOutputError,
  type ChatMessage,
  type LlmProvider,
  type StructuredRequest,
  type StructuredResult,
} from "./types";

export const MAX_REPAIRS = 2;

/** Models sometimes wrap JSON in prose or code fences; extract the outermost JSON value. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fenced ? fenced[1]! : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.search(/[{[]/);
    const end = Math.max(candidate.lastIndexOf("}"), candidate.lastIndexOf("]"));
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new SyntaxError("no JSON value found");
  }
}

export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { target: "draft-7", unrepresentable: "any" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}

/**
 * Calls a provider and returns schema-valid data (AI-02). Invalid output gets at most MAX_REPAIRS repair turns
 * that quote the validation errors; after that an LlmOutputError is thrown and nothing is returned, so invalid
 * model output can never reach persistence. Transport errors propagate for the caller to handle (fallback).
 * With `onText`, the first attempt streams raw text to the caller for display; validation still runs on the
 * complete text, so streaming changes what the user sees while waiting, never what is accepted.
 */
export async function generateStructured<S extends z.ZodType>(
  provider: LlmProvider,
  req: StructuredRequest<S>,
  opts: { onText?: (chunk: string) => void } = {},
): Promise<StructuredResult<z.output<S>>> {
  const jsonSchema = toJsonSchema(req.schema);
  const messages: ChatMessage[] = [...req.messages];
  const usage = { inputTokens: 0, outputTokens: 0 };
  let issues: string[] = [];
  for (let attempt = 1; attempt <= MAX_REPAIRS + 1; attempt++) {
    // Only the first attempt streams: it is the answer the user is waiting for. Repair turns run quietly and the
    // validated result replaces whatever was shown.
    const call = { ...req, messages, jsonSchema };
    const res =
      attempt === 1 && opts.onText && provider.stream
        ? await provider.stream(call, { onText: opts.onText })
        : await provider.complete(call);
    usage.inputTokens += res.usage.inputTokens;
    usage.outputTokens += res.usage.outputTokens;
    let parsed: unknown;
    try {
      parsed = extractJson(res.text);
    } catch {
      issues = ["output was not valid JSON"];
    }
    if (parsed !== undefined) {
      const result = req.schema.safeParse(parsed);
      if (result.success)
        return { data: result.data, provider: res.provider, model: res.model, usage, attempts: attempt };
      issues = result.error.issues.slice(0, 20).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    }
    messages.push(
      { role: "assistant", content: res.text.slice(0, 20_000) },
      {
        role: "user",
        content: `Your previous output did not match the required JSON schema "${req.schemaName}". Problems:\n- ${issues.join("\n- ")}\nReturn only corrected JSON that matches the schema.`,
      },
    );
  }
  throw new LlmOutputError(provider.id, issues);
}
