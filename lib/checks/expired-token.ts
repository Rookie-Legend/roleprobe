import { findAllowedCalls } from "@/lib/scanner/calls";
import { readJwt } from "@/lib/scanner/jwt";
import type { Check } from "@/lib/scanner/types";
import { noAttack, probe } from "./probe";

/** Sends an expired token that the user supplied. The API should refuse it. */
export const expiredToken: Check = {
  type: "EXPIRED_TOKEN",
  async run(context) {
    const { endpoint, identities, baseUrl } = context;
    if (endpoint.policy === "PUBLIC") return noAttack(context, "EXPIRED_TOKEN", "SKIPPED", "The endpoint is meant to be public.");

    const allowed = findAllowedCalls(endpoint, identities, baseUrl);
    if ("problem" in allowed) return noAttack(context, "EXPIRED_TOKEN", "INCONCLUSIVE", allowed.problem);

    // Any allowed user will do, so use one who has an expired token.
    const call = allowed.calls.find(({ caller }) => caller.expiredToken !== null);
    const token = call?.caller.expiredToken;
    if (!call || !token) return noAttack(context, "EXPIRED_TOKEN", "SKIPPED", "No allowed test user has an expired token.");

    const jwt = readJwt(token);
    if (!jwt) return noAttack(context, "EXPIRED_TOKEN", "SKIPPED", "The expired token is not a JWT.");
    // A token that still works would look like a bug in the API. "exp" is in seconds.
    if (typeof jwt.payload.exp !== "number" || jwt.payload.exp > Date.now() / 1000) {
      return noAttack(context, "EXPIRED_TOKEN", "INCONCLUSIVE", "The token given as expired has not expired yet.");
    }

    return probe(context, {
      check: "EXPIRED_TOKEN",
      call,
      token,
      identityId: call.caller.id,
      authorization: `${call.caller.name}'s expired token`,
      summary: "Accepted an expired token.",
      // Less severe than forging a token: the attacker first needs a real one.
      severity: "MEDIUM",
      title: `${endpoint.method} ${endpoint.path} accepts expired tokens`,
      remediation: "Reject tokens whose exp time has passed. JWT libraries do this by default, so check that it has not been turned off.",
    });
  },
};
