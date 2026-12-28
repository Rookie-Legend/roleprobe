import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

describe("parseEnv", () => {
  it("accepts a PostgreSQL URL", () => {
    const url = "postgresql://user:pass@localhost:5432/db";
    expect(parseEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url);
  });

  it("names a missing variable", () => {
    expect(() => parseEnv({})).toThrow("DATABASE_URL");
  });

  it("rejects another protocol without leaking the value", () => {
    const parse = () => parseEnv({ DATABASE_URL: "mysql://user:hunter2@localhost/db" });
    expect(parse).toThrow("DATABASE_URL");
    expect(parse).not.toThrow("hunter2");
  });
});
