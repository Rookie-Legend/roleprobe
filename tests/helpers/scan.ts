import { createApp, type Mode } from "@/demo-api/app";
import { createClient } from "@/lib/scanner/client";
import { runScan } from "@/lib/scanner/run";
import type { Check, CheckReport, ScanIdentity } from "@/lib/scanner/types";
import { parseAllowlist } from "@/lib/security/allowlist";
import { DEMO_SECRET, demoEndpoints, demoIdentities } from "./demo";
import { listen } from "./servers";

/** Runs checks against a fresh demo API, including POST. */
export async function scanDemo(mode: Mode, checks: Check[], identities: ScanIdentity[] = demoIdentities()): Promise<CheckReport[]> {
  const server = createApp(mode, DEMO_SECRET);
  const baseUrl = await listen(server);
  try {
    const send = createClient({ allowlist: parseAllowlist(`${new URL(baseUrl).host}+private`), minIntervalMs: 0 });
    const reports: CheckReport[] = [];
    const target = { baseUrl, endpoints: demoEndpoints(), identities };
    for await (const report of runScan(target, { checks, send, allowUnsafeMethods: true })) reports.push(report);
    return reports;
  } finally {
    server.close();
  }
}

/** Lists findings as "CHECK METHOD /path". */
export const flagged = (reports: CheckReport[]) =>
  reports.filter((report) => report.outcome === "FLAGGED").map((report) => `${report.check} ${report.endpointId}`).sort();
