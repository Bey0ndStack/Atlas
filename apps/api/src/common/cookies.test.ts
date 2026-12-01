import { describe, expect, it } from "vitest";
import { parseCookies } from "./cookies";

describe("parseCookies", () => {
  it("parses names and values, trims and decodes", () => {
    expect(parseCookies('a=1; atlas_session=abc%2Bdef ; b="q"')).toEqual({
      a: "1",
      atlas_session: "abc+def",
      b: "q",
    });
  });
  it("keeps the first value of duplicate names and ignores junk", () => {
    expect(parseCookies("x=1; x=2; =bad; novalue")).toEqual({ x: "1" });
  });
  it("handles missing headers and invalid encodings", () => {
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies("x=%E0%A4%A")).toEqual({ x: "%E0%A4%A" });
  });
});
