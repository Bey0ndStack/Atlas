import type { z } from "zod";
import { ValidationError } from "@/server/errors";

/** Parses input with a Zod schema and converts failures into a ValidationError with field errors. */
export function parseOrThrow<S extends z.ZodType>(schema: S, input: unknown, field?: string): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = field ?? (issue.path.length ? issue.path.join(".") : "_form");
    (fieldErrors[key] ??= []).push(issue.message);
  }
  throw new ValidationError("Please correct the highlighted fields", fieldErrors);
}
