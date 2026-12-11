/**
 * Minimal HCL writer for the template-based Terraform generator (docs/TERRAFORM_GENERATION.md).
 *
 * It only produces what the templates need and follows `terraform fmt` conventions (two-space indent, `=` aligned
 * across consecutive single-line attributes, one blank line between blocks) so generated files are already
 * canonical. Output is pure text: no clock, no randomness, so identical input gives byte-identical output.
 */

export const INDENT = "  ";

/** A quoted HCL string literal. Interpolation and directive openers are escaped, so IR text can never inject HCL. */
export function hclString(value: string): string {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")
    // Function replacements: in a replacement *string*, `$$` means a literal `$`, which would undo the escape.
    .replace(/\$\{/g, () => "$${")
    .replace(/%\{/g, () => "%%{");
  return `"${escaped}"`;
}

/** An HCL list of expressions on one line, e.g. `[aws_internet_gateway.igw]`. */
export const hclList = (items: string[]) => `[${items.join(", ")}]`;

/** A single-line HCL object, e.g. `{ Name = "x" }`. Keys must be plain identifiers. */
export function hclObject(entries: [string, string][]): string {
  return `{ ${entries.map(([k, v]) => `${k} = ${v}`).join(", ")} }`;
}

export type Attribute = [name: string, expression: string];

/** Consecutive attributes with their `=` aligned to the longest name, as `terraform fmt` does. */
export function alignedAttributes(attributes: Attribute[]): string[] {
  const width = Math.max(0, ...attributes.map(([name]) => name.length));
  return attributes.map(([name, expression]) => `${name.padEnd(width)} = ${expression}`);
}

/** A block: `header {`, an indented body, `}`. Body lines that are empty stay empty (no trailing spaces). */
export function block(header: string, body: string[]): string[] {
  return [`${header} {`, ...body.map((line) => (line ? `${INDENT}${line}` : "")), "}"];
}

/** A multi-line object assigned to an attribute, keys aligned: `name = {` … `}`. */
export function objectAttribute(name: string, entries: Attribute[]): string[] {
  return [`${name} = {`, ...alignedAttributes(entries).map((line) => `${INDENT}${line}`), "}"];
}

/** Joins top-level blocks with one blank line and ends the file with exactly one newline. */
export function file(blocks: string[][]): string {
  return `${blocks.map((b) => b.join("\n")).join("\n\n")}\n`;
}
