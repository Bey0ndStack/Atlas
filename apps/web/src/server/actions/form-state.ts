import { AppError, RateLimitError, ValidationError } from "@/server/errors";
import { log } from "@/server/log";

import type { FormState } from "@/lib/form-state";

export type { FormState };

/** Maps domain errors to a safe form state. Unknown errors are logged and shown generically. */
export function toFormState(err: unknown, values?: Record<string, string>): FormState {
  if (err instanceof ValidationError) return { message: err.message, fieldErrors: err.fieldErrors, values };
  if (err instanceof RateLimitError) {
    return { message: `${err.message} (about ${err.retryAfterSeconds}s)`, values };
  }
  if (err instanceof AppError) return { message: err.message, values };
  log.error("unhandled action error", { err });
  return { message: "Something went wrong on our side. Please try again.", values };
}

export function formValues(formData: FormData, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.map((k) => [k, String(formData.get(k) ?? "")]));
}
