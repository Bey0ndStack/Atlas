import "server-only";
import { notFound } from "next/navigation";
import { NotFoundError } from "@/server/errors";

/** Server-component helper: turn tenant NotFound/unauthorized lookups into a 404 page. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
}
