import { describe, expect, it } from "vitest";
import { alignedAttributes, block, file, hclString, objectAttribute } from "./hcl";

describe("HCL writer", () => {
  it("escapes everything that could break out of a string or start an interpolation", () => {
    expect(hclString('a"b\\c')).toBe('"a\\"b\\\\c"');
    expect(hclString("line1\nline2\t\r")).toBe('"line1\\nline2\\t\\r"');
    expect(hclString("${var.secret}")).toBe('"$${var.secret}"');
    expect(hclString("%{ if true }x%{ endif }")).toBe('"%%{ if true }x%%{ endif }"');
  });

  it("aligns equals signs like terraform fmt", () => {
    expect(
      alignedAttributes([
        ["a", "1"],
        ["long_name", "2"],
      ]),
    ).toEqual(["a         = 1", "long_name = 2"]);
  });

  it("indents block bodies by two spaces and leaves blank lines empty", () => {
    expect(block('resource "x" "y"', ["a = 1", "", "b = 2"]).join("\n")).toBe(
      'resource "x" "y" {\n  a = 1\n\n  b = 2\n}',
    );
  });

  it("writes aligned multi-line objects and ends files with exactly one newline", () => {
    expect(
      objectAttribute("value", [
        ["a", "1"],
        ["bb", "2"],
      ]).join("\n"),
    ).toBe("value = {\n  a  = 1\n  bb = 2\n}");
    expect(
      file([
        ["x {", "}"],
        ["y {", "}"],
      ]),
    ).toBe("x {\n}\n\ny {\n}\n");
  });
});
