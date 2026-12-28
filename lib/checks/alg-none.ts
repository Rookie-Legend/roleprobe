import { findAllowedCalls } from "@/lib/scanner/calls";
import { readJwt, writeJwt } from "@/lib/scanner/jwt";
import type { Check } from "@/lib/scanner/types";
import { noAttack, probe } from "./probe";

/** Sends the same claims in an unsigned JWT that says it needs no signature. */
export const algNone: Check = {
  type: "ALG_NONE",
  async run(context) {
    const { endpoint, identities, baseUrl } = context;
    if (endpoint.policy === "PUBLIC") return noAttack(context, "ALG_NONE", "SKIPPED", "The endpoint is meant to be public.");

    const allowed = findAllowedCalls(endpoint, identities, baseUrl);
    if ("problem" in allowed) return noAttack(context, "ALG_NONE", "INCONCLUSIVE", allowed.problem);

    const [call] = allowed.calls;
    const jwt = readJwt(call.caller.token);
    if (!jwt) return noAttack(context, "ALG_NONE", "SKIPPED", "The token is not a JWT.");

    return probe(context, {
      check: "ALG_NONE",
      call,
      token: writeJwt({ header: { ...jwt.header, alg: "none" }, payload: jwt.payload, signature: "" }),
      identityId: call.caller.id,
      authorization: `${call.caller.name}'s claims in an unsigned token with alg set to none`,
      summary: "Accepted a token with no signature.",
      severity: "CRITICAL",
      title: `${endpoint.method} ${endpoint.path} accepts unsigned tokens`,
      remediation: "Set the exact signing algorithm the API expects when verifying tokens. Never let the token's own header choose it.",
    });
  },
};
