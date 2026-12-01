import { describe, expect, it } from "vitest";
import { aiPriceTableSchema, costMicroUsd, priceFor } from "./ai-pricing";

/** Test-only prices: these numbers are not any provider's real prices. */
const table = aiPriceTableSchema.parse({
  currency: "USD",
  prices: [
    {
      provider: "acme",
      model: "m1",
      inputUsdPerMillionTokens: 3,
      outputUsdPerMillionTokens: 15,
      effectiveFrom: "2026-01-01",
      source: "https://example.test/pricing",
    },
    {
      provider: "acme",
      model: "m1",
      inputUsdPerMillionTokens: 2,
      outputUsdPerMillionTokens: 10,
      effectiveFrom: "2026-06-01",
      source: "https://example.test/pricing",
    },
    {
      provider: "acme",
      model: "e1",
      kind: "embedding",
      inputUsdPerMillionTokens: 0.02,
      effectiveFrom: "2026-01-01",
      source: "https://example.test/pricing",
    },
  ],
});

describe("AI pricing (AI-04)", () => {
  it("picks the latest price in effect on the call's day", () => {
    expect(
      priceFor(table, "chat", "acme", "m1", new Date("2026-03-15T12:00:00Z"))!.inputUsdPerMillionTokens,
    ).toBe(3);
    expect(
      priceFor(table, "chat", "acme", "m1", new Date("2026-06-01T00:00:00Z"))!.inputUsdPerMillionTokens,
    ).toBe(2);
    expect(priceFor(table, "chat", "acme", "m1", new Date("2025-12-31T23:59:59Z"))).toBeNull();
  });

  it("returns null for an unknown provider or model, a different kind, or no table: never a guess", () => {
    const at = new Date("2026-07-01Z");
    expect(priceFor(table, "chat", "acme", "m2", at)).toBeNull();
    expect(priceFor(table, "chat", "other", "m1", at)).toBeNull();
    expect(priceFor(table, "chat", "acme", "e1", at)).toBeNull();
    expect(priceFor(null, "chat", "acme", "m1", at)).toBeNull();
  });

  it("computes micro-dollars exactly: X USD per million tokens is X micro-dollars per token", () => {
    const p = priceFor(table, "chat", "acme", "m1", new Date("2026-03-01Z"))!;
    // 1,000 input × 3 + 500 output × 15 = 10,500 micro-dollars = $0.0105
    expect(costMicroUsd(p, { inputTokens: 1000, outputTokens: 500 })).toBe(10_500);
    const e = priceFor(table, "embedding", "acme", "e1", new Date("2026-03-01Z"))!;
    expect(costMicroUsd(e, { inputTokens: 1234 })).toBe(25); // 24.68 rounds to 25
    expect(costMicroUsd(p, { inputTokens: 0, outputTokens: 0 })).toBe(0);
  });

  it("rejects malformed tables: negative prices, missing source, other currencies, duplicates", () => {
    const base = {
      provider: "a",
      model: "b",
      inputUsdPerMillionTokens: 1,
      effectiveFrom: "2026-01-01",
      source: "https://x.test",
    };
    expect(
      aiPriceTableSchema.safeParse({ currency: "USD", prices: [{ ...base, inputUsdPerMillionTokens: -1 }] })
        .success,
    ).toBe(false);
    expect(
      aiPriceTableSchema.safeParse({ currency: "USD", prices: [{ ...base, source: undefined }] }).success,
    ).toBe(false);
    expect(aiPriceTableSchema.safeParse({ currency: "EUR", prices: [base] }).success).toBe(false);
    expect(aiPriceTableSchema.safeParse({ currency: "USD", prices: [base, base] }).success).toBe(false);
    expect(
      aiPriceTableSchema.safeParse({ currency: "USD", prices: [{ ...base, effectiveFrom: "June 2026" }] })
        .success,
    ).toBe(false);
  });
});
