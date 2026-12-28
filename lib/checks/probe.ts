import type { AllowedCall } from "@/lib/scanner/calls";
import { baselineProblem, compareToBaseline, containsValue } from "@/lib/scanner/compare";
import type { CheckContext, CheckReport, CheckType, FindingDetails } from "@/lib/scanner/types";

export interface Attack {
  check: CheckType;
  /** A request that should work, and the user it should work for. */
  call: AllowedCall;
  /** What to send instead of the allowed user's token. Null sends no token. */
  token: string | null;
  /** Whose token this is based on, or null if there is none. */
  identityId: string | null;
  /** Describes the token in the finding, without revealing it. */
  authorization: string;
  /** Starts the reason for a finding, such as "Worked without a token." */
  summary: string;
  severity: FindingDetails["severity"];
  title: string;
  remediation: string;
  /** If the allowed response holds this value, the attempt must hold it too. */
  mustContain?: string | null;
}

/**
 * The steps every check shares:
 * 1. Make the request as an allowed user, to see what success looks like.
 * 2. Make the same request as the attacker.
 * 3. Flag it only if the attacker got what the allowed user got.
 */
export async function probe({ endpoint, send }: CheckContext, attack: Attack): Promise<CheckReport> {
  const { check, call, identityId } = attack;
  const report = { check, endpointId: endpoint.id, identityId };
  const request = { method: endpoint.method, url: call.url };

  const baseline = await send({ ...request, token: call.caller.token });
  const problem = baselineProblem(baseline);
  if (problem) return { ...report, outcome: "INCONCLUSIVE", reason: problem };

  const response = await send({ ...request, token: attack.token });
  const comparison = compareToBaseline(baseline, response);
  if (comparison.result === "refused") return { ...report, outcome: "PASSED", reason: comparison.reason };
  if (comparison.result === "unclear") return { ...report, outcome: "INCONCLUSIVE", reason: comparison.reason };

  const { mustContain } = attack;
  if (mustContain && containsValue(baseline, mustContain) && !containsValue(response, mustContain)) {
    return { ...report, outcome: "INCONCLUSIVE", reason: "The response looks similar but is about a different record. Check it by hand." };
  }

  // If the endpoint works with no token at all, that is the real cause, and the missing
  // token check reports it. Flagging it again here would count one bug several times.
  if (attack.token !== null) {
    const withoutToken = await send({ ...request, token: null });
    if (compareToBaseline(baseline, withoutToken).result === "match") {
      return { ...report, outcome: "INCONCLUSIVE", reason: "The endpoint works without any token. Fix that first, then scan again." };
    }
  }

  return {
    ...report,
    outcome: "FLAGGED",
    reason: `${attack.summary} ${comparison.reason}`,
    finding: {
      severity: attack.severity,
      confidence: comparison.confidence,
      title: attack.title,
      remediation: attack.remediation,
      request: { ...request, authorization: attack.authorization },
      response,
      baseline,
    },
  };
}

/**
 * Tries several attackers and gives one result: the first finding, otherwise the
 * first unclear result, otherwise a pass. One unclear attempt means it is not a clean pass.
 */
export async function probeEach(context: CheckContext, attacks: [Attack, ...Attack[]]): Promise<CheckReport> {
  const reports: CheckReport[] = [];
  for (const attack of attacks) {
    const report = await probe(context, attack);
    if (report.outcome === "FLAGGED") return report;
    reports.push(report);
  }
  return reports.find((report) => report.outcome === "INCONCLUSIVE") ?? reports[0]!;
}

/** A result for a check that did not send its attack. */
export function noAttack(
  { endpoint }: CheckContext,
  check: CheckType,
  outcome: "SKIPPED" | "INCONCLUSIVE",
  reason: string,
): CheckReport {
  return { check, endpointId: endpoint.id, identityId: null, outcome, reason };
}
