import { findAllowedCalls, hasAllowedRole } from "@/lib/scanner/calls";
import type { Check } from "@/lib/scanner/types";
import { noAttack, probeEach, type Attack } from "./probe";

/** One user requests a record that belongs to another (BOLA, also called IDOR). */
export const bola: Check = {
  type: "BOLA",
  async run(context) {
    const { endpoint, identities, baseUrl } = context;
    if (endpoint.policy !== "OWNER") return noAttack(context, "BOLA", "SKIPPED", "Applies only to owner-only endpoints.");

    const allowed = findAllowedCalls(endpoint, identities, baseUrl);
    if ("problem" in allowed) return noAttack(context, "BOLA", "INCONCLUSIVE", allowed.problem);

    const attacks: Attack[] = [];
    for (const attacker of identities) {
      if (hasAllowedRole(endpoint, attacker)) continue; // For example, an admin who may read every record.
      const call = allowed.calls.find(
        ({ caller, recordId }) =>
          caller.id !== attacker.id &&
          // Two users can share a record. Reading a shared one is fine.
          !attacker.resources.some((resource) => resource.type === endpoint.resourceType && resource.id === recordId),
      );
      if (!call) continue;
      attacks.push({
        check: "BOLA",
        call,
        token: attacker.token,
        identityId: attacker.id,
        authorization: `${attacker.name}'s token (role: ${attacker.role})`,
        summary: `${attacker.name} read a record that belongs to ${call.caller.name}.`,
        severity: "HIGH",
        title: `${endpoint.method} ${endpoint.path} exposes other users' records`,
        remediation:
          "After loading the record, check that it belongs to the logged-in user before returning it. Hard-to-guess IDs are not a replacement for this check.",
        mustContain: call.recordId,
      });
    }

    const [first, ...rest] = attacks;
    if (!first) {
      return noAttack(context, "BOLA", "INCONCLUSIVE", "Needs a second test user who does not own the record and has no special role.");
    }
    return probeEach(context, [first, ...rest]);
  },
};
