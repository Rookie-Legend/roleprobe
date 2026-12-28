import { findAllowedCalls } from "@/lib/scanner/calls";
import type { Check } from "@/lib/scanner/types";
import { noAttack, probe } from "./probe";

/** Sends the request with no token. A protected endpoint should refuse it. */
export const missingToken: Check = {
  type: "MISSING_TOKEN",
  async run(context) {
    const { endpoint, identities, baseUrl } = context;
    if (endpoint.policy === "PUBLIC") return noAttack(context, "MISSING_TOKEN", "SKIPPED", "The endpoint is meant to be public.");

    const allowed = findAllowedCalls(endpoint, identities, baseUrl);
    if ("problem" in allowed) return noAttack(context, "MISSING_TOKEN", "INCONCLUSIVE", allowed.problem);

    return probe(context, {
      check: "MISSING_TOKEN",
      call: allowed.calls[0],
      token: null,
      identityId: null,
      authorization: "none",
      summary: "Worked without a token.",
      // Data limited to an owner or a role is worse to expose than data every user can see.
      severity: endpoint.policy === "AUTHENTICATED" ? "HIGH" : "CRITICAL",
      title: `${endpoint.method} ${endpoint.path} works without logging in`,
      remediation:
        "Require a valid token before running this route. Apply the login check to every route by default, and list public routes as exceptions.",
    });
  },
};
