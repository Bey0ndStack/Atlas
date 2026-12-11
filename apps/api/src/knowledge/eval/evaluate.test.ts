import { describe, expect, it } from "vitest";
import { parseGoldenSet } from "./evaluate";

const q = (text: string, expectIds = ["aws/rds-multi-az"]) => ({ q: text, expect: expectIds });

describe("external question sets for retrieval evaluation (RAG-03)", () => {
  it("accepts a well-formed set and defaults k to 5", () => {
    const set = parseGoldenSet({ questions: [q("How do I make a database highly available?")] });
    expect(set.k).toBe(5);
    expect(set.questions).toHaveLength(1);
  });

  it("rejects malformed files instead of scoring them", () => {
    expect(() => parseGoldenSet(null)).toThrow(/JSON object/);
    expect(() => parseGoldenSet({ k: 0, questions: [] })).toThrow(/k must be/);
    expect(() => parseGoldenSet({ questions: "no" })).toThrow(/array/);
    expect(() => parseGoldenSet({ questions: [q("short")] })).toThrow(/question 1/);
    expect(() => parseGoldenSet({ questions: [{ q: "A long enough question", expect: [] }] })).toThrow(
      /expected document ids/,
    );
  });

  it("rejects duplicate questions, which would inflate the score", () => {
    expect(() =>
      parseGoldenSet({ questions: [q("Same question twice here"), q("same question twice here")] }),
    ).toThrow(/duplicate/);
  });

  it("enforces a minimum size so a handful of easy questions cannot pass as evidence", () => {
    expect(() => parseGoldenSet({ questions: [q("Only one question, long enough")] }, 30)).toThrow(
      /at least 30/,
    );
  });
});
