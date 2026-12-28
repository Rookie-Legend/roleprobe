import { z } from "zod";

/** Most severe first. */
export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const CHECK_NAMES = {
  MISSING_TOKEN: "Missing token",
  TAMPERED_TOKEN: "Tampered token",
  ALG_NONE: "alg none",
  EXPIRED_TOKEN: "Expired token",
  BOLA: "BOLA / IDOR",
  BFLA: "BFLA",
} as const;

const savedResponse = z.object({ status: z.number(), body: z.string() });
const savedRequest = z.object({ method: z.string(), url: z.string(), authorization: z.string() });

export interface FindingView {
  id: string;
  check: string;
  severity: Severity;
  confidence: string;
  title: string;
  reason: string;
  remediation: string;
  request: z.infer<typeof savedRequest>;
  response: z.infer<typeof savedResponse>;
  baseline: z.infer<typeof savedResponse>;
}

interface SavedResult {
  check: keyof typeof CHECK_NAMES;
  reason: string;
  finding: {
    id: string;
    severity: Severity;
    confidence: string;
    title: string;
    remediation: string;
    request: unknown;
    response: unknown;
  } | null;
}

/** Turns saved results into findings ready to show, most severe first. */
export function toFindings(results: SavedResult[]): FindingView[] {
  return results
    .flatMap(({ check, reason, finding }) => {
      if (!finding) return [];
      const { baseline, ...response } = savedResponse.extend({ baseline: savedResponse }).parse(finding.response);
      return [{ ...finding, check: CHECK_NAMES[check], reason, request: savedRequest.parse(finding.request), response, baseline }];
    })
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.title.localeCompare(b.title));
}

/** The dashboard filter. "ALL" keeps everything. */
export function filterBySeverity(findings: FindingView[], severity: Severity | "ALL"): FindingView[] {
  return severity === "ALL" ? findings : findings.filter((finding) => finding.severity === severity);
}

/** Indents a JSON body so it is easier to read. Other text is left alone. */
export function prettyBody(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}
