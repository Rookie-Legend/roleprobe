import { RequestError } from "./client";
import type { Check, CheckReport, ScanTarget, Send } from "./types";

export interface ScanOptions {
  checks: Check[];
  send: Send;
  /** GET is always allowed. Other methods can change data, so they need an opt-in. */
  allowUnsafeMethods: boolean;
}

/**
 * Remembers GET responses, so checks on the same endpoint can share a baseline
 * instead of repeating it. Other methods can change data, so they are always sent.
 */
function rememberGets(send: Send): Send {
  const remembered = new Map<string, ReturnType<Send>>();
  return (request) => {
    if (request.method !== "GET") return send(request);
    const key = JSON.stringify([request.url, request.token]);
    const response = remembered.get(key) ?? send(request);
    remembered.set(key, response);
    return response;
  };
}

/** Runs every check on every endpoint, one request at a time, giving back results as they come. */
export async function* runScan(target: ScanTarget, options: ScanOptions): AsyncGenerator<CheckReport> {
  for (const endpoint of target.endpoints) {
    const send = rememberGets(options.send);
    for (const check of options.checks) {
      const base = { check: check.type, endpointId: endpoint.id, identityId: null };

      if (endpoint.policy === null) {
        yield { ...base, outcome: "SKIPPED", reason: "The endpoint has not been reviewed." };
        continue;
      }
      if (endpoint.method !== "GET" && !options.allowUnsafeMethods) {
        yield { ...base, outcome: "SKIPPED", reason: `${endpoint.method} can change data and was not turned on for this scan.` };
        continue;
      }
      try {
        yield await check.run({ endpoint, identities: target.identities, baseUrl: target.baseUrl, send });
      } catch (error) {
        // A failed request affects one check. Anything else, such as a safety rule, stops the scan.
        if (!(error instanceof RequestError)) throw error;
        yield { ...base, outcome: "INCONCLUSIVE", reason: error.message };
      }
    }
  }
}
