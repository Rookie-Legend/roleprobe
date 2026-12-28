import { describe, expect, it } from "vitest";
import { signToken } from "@/demo-api/auth";
import { checks } from "@/lib/checks";
import { expiredToken } from "@/lib/checks/expired-token";
import { DEMO_SECRET, demoIdentities } from "@/tests/helpers/demo";
import { flagged, scanDemo } from "@/tests/helpers/scan";

const withExpiredToken = (token: string | null) => demoIdentities().map((identity) => ({ ...identity, expiredToken: token }));

describe("expired token check", () => {
  it("1. flags only GET /benefits in vulnerable mode", async () => {
    expect(flagged(await scanDemo("vulnerable", [expiredToken]))).toEqual(["EXPIRED_TOKEN GET /benefits"]);
  });

  it("2. passes every protected endpoint in fixed mode", async () => {
    const outcomes = (await scanDemo("fixed", [expiredToken])).map((report) => report.outcome).sort();
    expect(outcomes).toEqual([...Array(10).fill("PASSED"), "SKIPPED", "SKIPPED"]); // two public endpoints
  });

  it.each([
    ["3. there is no expired token", null],
    ["4. the expired token is not a JWT", "opaque-token"],
  ])("is skipped when %s", async (_name, token) => {
    const reports = await scanDemo("vulnerable", [expiredToken], withExpiredToken(token));
    expect(new Set(reports.map((report) => report.outcome))).toEqual(new Set(["SKIPPED"]));
    expect(reports.some((report) => report.reason === "Not written yet.")).toBe(false);
  });

  it("5. is inconclusive when the token has not actually expired", async () => {
    const stillValid = signToken({ sub: "2", role: "employee", exp: Math.floor(Date.now() / 1000) + 3600 }, DEMO_SECRET);
    const reports = await scanDemo("fixed", [expiredToken], withExpiredToken(stillValid));
    expect(reports.find((report) => report.endpointId === "GET /benefits")?.outcome).toBe("INCONCLUSIVE");
  });

  it("6. is included in every scan", () => {
    expect(checks).toContain(expiredToken);
  });
});
