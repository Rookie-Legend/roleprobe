import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp, type Mode } from "@/demo-api/app";
import { missingToken } from "@/lib/checks/missing-token";
import { buildUrl } from "@/lib/scanner/calls";
import { createClient, RequestError } from "@/lib/scanner/client";
import { runScan } from "@/lib/scanner/run";
import type { ApiRequest, CheckReport, Send } from "@/lib/scanner/types";
import { parseAllowlist } from "@/lib/security/allowlist";
import { DEMO_SECRET, demoEndpoints, demoIdentities } from "@/tests/helpers/demo";
import { listen } from "@/tests/helpers/servers";

async function collect(scan: AsyncGenerator<CheckReport>): Promise<CheckReport[]> {
  const reports: CheckReport[] = [];
  for await (const report of scan) reports.push(report);
  return reports;
}

const endpointsWith = (reports: CheckReport[], outcome: CheckReport["outcome"]) =>
  reports.filter((report) => report.outcome === outcome).map((report) => report.endpointId);

describe.each<Mode>(["vulnerable", "fixed"])("missing token check on the %s demo API", (mode) => {
  const server = createApp(mode, DEMO_SECRET);
  let baseUrl = "";
  let send: Send;
  let sent: ApiRequest[] = [];

  beforeAll(async () => {
    baseUrl = await listen(server);
    const client = createClient({ allowlist: parseAllowlist(`${new URL(baseUrl).host}+private`), minIntervalMs: 0 });
    send = (request) => {
      sent.push(request);
      return client(request);
    };
  });
  afterAll(() => server.close());

  const scan = (allowUnsafeMethods: boolean) => {
    sent = [];
    const target = { baseUrl, endpoints: demoEndpoints(), identities: demoIdentities() };
    return collect(runScan(target, { checks: [missingToken], send, allowUnsafeMethods }));
  };

  it("flags only the planted bug and sends only GET requests", async () => {
    const reports = await scan(false);
    expect(endpointsWith(reports, "FLAGGED")).toEqual(mode === "vulnerable" ? ["GET /employees"] : []);
    expect(endpointsWith(reports, "INCONCLUSIVE")).toEqual([]);
    expect(endpointsWith(reports, "SKIPPED").sort()).toEqual([
      "GET /health",
      "GET /holidays",
      "POST /admin/leave-requests/{leaveRequestId}/approve",
    ]);
    expect(new Set(sent.map((request) => request.method))).toEqual(new Set(["GET"]));
  });

  it("tests other methods only with the opt-in", async () => {
    const reports = await scan(true);
    expect(endpointsWith(reports, "PASSED")).toContain("POST /admin/leave-requests/{leaveRequestId}/approve");
    expect(sent.some((request) => request.method === "POST")).toBe(true);
  });
});

describe("runScan", () => {
  const endpoints = demoEndpoints().filter(({ path }) => path === "/employees" || path === "/payslips/{payslipId}");
  const run = (send: Send, overrides: { identities?: ReturnType<typeof demoIdentities>; policy?: null } = {}) =>
    collect(
      runScan(
        {
          baseUrl: "http://api.test",
          endpoints: endpoints.map((endpoint) => ("policy" in overrides ? { ...endpoint, policy: null } : endpoint)),
          identities: overrides.identities ?? demoIdentities(),
        },
        { checks: [missingToken], send, allowUnsafeMethods: false },
      ),
    );
  const outcomes = (reports: CheckReport[]) => reports.map((report) => report.outcome);

  it("is inconclusive, not passed, when the allowed user's request fails", async () => {
    expect(outcomes(await run(async () => ({ status: 401, body: "{}" })))).toEqual(["INCONCLUSIVE", "INCONCLUSIVE"]);
    expect(outcomes(await run(() => Promise.reject(new RequestError("No response"))))).toEqual(["INCONCLUSIVE", "INCONCLUSIVE"]);
    expect(outcomes(await run(async () => ({ status: 200, body: "{}" }), { identities: [] }))).toEqual(["INCONCLUSIVE", "INCONCLUSIVE"]);
  });

  it("sends nothing to endpoints that have not been reviewed", async () => {
    const send = () => Promise.reject(new Error("should not be called"));
    expect(outcomes(await run(send, { policy: null }))).toEqual(["SKIPPED", "SKIPPED"]);
  });

  it("stops on unexpected errors instead of hiding them", async () => {
    await expect(run(() => Promise.reject(new TypeError("bug")))).rejects.toThrow("bug");
  });
});

it("keeps record IDs from changing the path", () => {
  const url = (id: string) => buildUrl("http://api.test", "/payslips/{id}", new Map([["id", id]]));
  expect(url("a/../../admin?x=1#y")).toBe("http://api.test/payslips/a%2F..%2F..%2Fadmin%3Fx%3D1%23y");
  expect(() => url("..")).toThrow();
});
