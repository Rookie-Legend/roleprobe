import { findAllowedCalls } from "@/lib/scanner/calls";
import { readJwt, writeJwt } from "@/lib/scanner/jwt";
import type { Check } from "@/lib/scanner/types";
import { noAttack, probe } from "./probe";

/** Changes the JWT's payload but keeps the old signature, which no longer fits. */
export const tamperedToken: Check = {
  type: "TAMPERED_TOKEN",
  async run(context) {
    const { endpoint, identities, baseUrl } = context;
    if (endpoint.policy === "PUBLIC") return noAttack(context, "TAMPERED_TOKEN", "SKIPPED", "The endpoint is meant to be public.");

    const allowed = findAllowedCalls(endpoint, identities, baseUrl);
    if ("problem" in allowed) return noAttack(context, "TAMPERED_TOKEN", "INCONCLUSIVE", allowed.problem);

    const [call] = allowed.calls;
    const jwt = readJwt(call.caller.token);
    if (!jwt) return noAttack(context, "TAMPERED_TOKEN", "SKIPPED", "The token is not a JWT.");

    return probe(context, {
      check: "TAMPERED_TOKEN",
      call,
      // An extra claim is enough to break the signature. The user stays the same, so an API
      // that skips the signature check gives the same response as before.
      token: writeJwt({ ...jwt, payload: { ...jwt.payload, roleprobe: "tampered" } }),
      identityId: call.caller.id,
      authorization: `${call.caller.name}'s token with a changed payload and the old signature`,
      summary: "Accepted a token whose payload was changed after signing.",
      severity: "CRITICAL",
      title: `${endpoint.method} ${endpoint.path} accepts tampered tokens`,
      remediation:
        "Verify the JWT signature with a trusted library before reading any claim. Do not use a decode-only function to log users in.",
    });
  },
};
