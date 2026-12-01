import { BadRequestException, type PipeTransform } from "@nestjs/common";
import type { z } from "zod";

/** Validates a request body with a Zod schema; field errors are returned, never raw input. */
export class ZodBody<S extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: S) {}
  transform(value: unknown): z.output<S> {
    const r = this.schema.safeParse(value);
    if (r.success) return r.data;
    throw new BadRequestException({
      code: "validation",
      message: "Invalid request",
      fieldErrors: Object.fromEntries(r.error.issues.map((i) => [i.path.join(".") || "_", i.message])),
    });
  }
}
