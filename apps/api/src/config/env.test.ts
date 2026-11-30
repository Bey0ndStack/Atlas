import { describe, expect, it } from "vitest";
import { loadApiEnv } from "./env";

describe("loadApiEnv", () => {
  it("defaults allowed origins to APP_URL and the port to 4000", () => {
    const env = loadApiEnv({ DATABASE_URL: "postgres://x@localhost/db", APP_URL: "https://atlas.example/" });
    expect(env.allowedOrigins).toEqual(["https://atlas.example"]);
    expect(env.API_PORT).toBe(4000);
  });
  it("accepts an explicit origin list", () => {
    const env = loadApiEnv({
      DATABASE_URL: "postgres://x@localhost/db",
      API_ALLOWED_ORIGINS: "https://a.io, https://b.io/",
    });
    expect(env.allowedOrigins).toEqual(["https://a.io", "https://b.io"]);
  });
  it("fails fast with a readable message", () => {
    expect(() => loadApiEnv({})).toThrow(/DATABASE_URL/);
  });
});
