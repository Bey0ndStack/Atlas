import { randomBytes } from "node:crypto";

/** URL-safe slug from free text: "My Shop API!" -> "my-shop-api". Never empty. */
export function slugify(input: string, maxLength = 48): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return slug || "untitled";
}

export function randomSuffix(bytes = 3): string {
  return randomBytes(bytes).toString("hex");
}
