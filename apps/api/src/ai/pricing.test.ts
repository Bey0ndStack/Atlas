import { describe, expect, it } from "vitest";
import { costMicroUsd, lookupPrice, parsePriceTable } from "./pricing";

describe("AI cost metering (AI-04)", () => {
  it("parses a configured price table and reports malformed entries instead of guessing", () => {
    const { table, errors } = parsePriceTable(
      JSON.stringify({
        "anthropic:*": { inputPerMTok: 3, outputPerMTok: 15 },
        "openai:text-embedding-3-small": { inputPerMTok: 0.02 },
        "gemini:x": { inputPerMTok: -1, outputPerMTok: 1 },
        nocolon: { inputPerMTok: 1, outputPerMTok: 1 },
      }),
    );
    expect(Object.keys(table).sort()).toEqual(["anthropic:*", "openai:text-embedding-3-small"]);
    expect(table["openai:text-embedding-3-small"]).toEqual({ inputPerMTok: 0.02, outputPerMTok: 0 });
    expect(errors).toHaveLength(2);
  });

  it("treats missing or broken configuration as 'no prices', not as free", () => {
    expect(parsePriceTable(undefined)).toEqual({ table: {}, errors: [] });
    expect(parsePriceTable("{not json").errors).toEqual(["ATLAS_AI_PRICING is not valid JSON"]);
    expect(parsePriceTable("[1]").errors).toEqual(["ATLAS_AI_PRICING must be a JSON object"]);
    expect(lookupPrice({}, "anthropic", "any-model")).toBeNull();
  });

  it("prefers an exact model price over the provider wildcard", () => {
    const table = {
      "anthropic:*": { inputPerMTok: 1, outputPerMTok: 2 },
      "anthropic:special": { inputPerMTok: 10, outputPerMTok: 20 },
    };
    expect(lookupPrice(table, "anthropic", "special")?.inputPerMTok).toBe(10);
    expect(lookupPrice(table, "anthropic", "other")?.inputPerMTok).toBe(1);
    expect(lookupPrice(table, "openai", "other")).toBeNull();
  });

  it("never bills the scripted fixture provider", () => {
    expect(lookupPrice({}, "fixture", "scripted")).toEqual({ inputPerMTok: 0, outputPerMTok: 0 });
  });

  it("computes micro-dollars: dollars per million tokens equals micro-dollars per token", () => {
    const price = { inputPerMTok: 3, outputPerMTok: 15 };
    expect(costMicroUsd({ inputTokens: 1_000_000, outputTokens: 0 }, price)).toBe(3_000_000);
    expect(costMicroUsd({ inputTokens: 1_200, outputTokens: 350 }, price)).toBe(1_200 * 3 + 350 * 15);
    expect(costMicroUsd({ inputTokens: 100 }, { inputPerMTok: 0.02, outputPerMTok: 0 })).toBe(2);
  });
});
