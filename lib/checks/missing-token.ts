import { findAllowedCall } from "@/lib/scanner/calls";
import { baselineProblem, compareToBaseline } from "@/lib/scanner/compare";
import type { Check } from "@/lib/scanner/types";

/** Sends the request with no token. A protected endpoint should refuse it. */
export const missingToken: Check = {
  type: "MISSING_TOKEN",
  async run({ endpoint, identities, baseUrl, send }) {
    const base = { check: "MISSING_TOKEN", endpointId: endpoint.id, identityId: null } as const;

    if (endpoint.policy === "PUBLIC") {
      return [{ ...base, outcome: "SKIPPED", reason: "The endpoint is meant to be public." }];
    }
    const call = findAllowedCall(endpoint, identities, baseUrl);
    if ("problem" in call) return [{ ...base, outcome: "INCONCLUSIVE", reason: call.problem }];

    const request = { method: endpoint.method, url: call.url };
    const baseline = await send({ ...request, token: call.caller.token });
    const problem = baselineProblem(baseline);
    if (problem) return [{ ...base, outcome: "INCONCLUSIVE", reason: problem }];

    const response = await send({ ...request, token: null });
    const comparison = compareToBaseline(baseline, response);
    if (comparison.result === "refused") return [{ ...base, outcome: "PASSED", reason: comparison.reason }];
    if (comparison.result === "unclear") return [{ ...base, outcome: "INCONCLUSIVE", reason: comparison.reason }];

    return [
      {
        ...base,
        outcome: "FLAGGED",
        reason: `Worked without a token. ${comparison.reason}`,
        finding: {
          // Data limited to an owner or a role is worse to expose than data every user can see.
          severity: endpoint.policy === "AUTHENTICATED" ? "HIGH" : "CRITICAL",
          confidence: comparison.confidence,
          title: `${endpoint.method} ${endpoint.path} works without logging in`,
          remediation:
            "Require a valid token before running this route. Apply the login check to every route by default, and list public routes as exceptions.",
          request: { ...request, authorization: "none" },
          response,
          baseline,
        },
      },
    ];
  },
};
