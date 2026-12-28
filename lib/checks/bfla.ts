import { findAllowedCalls, hasAllowedRole } from "@/lib/scanner/calls";
import type { Check } from "@/lib/scanner/types";
import { noAttack, probeEach, type Attack } from "./probe";

/** A user calls a function meant for another role, such as an employee using an admin route (BFLA). */
export const bfla: Check = {
  type: "BFLA",
  async run(context) {
    const { endpoint, identities, baseUrl } = context;
    if (endpoint.policy !== "ROLES") return noAttack(context, "BFLA", "SKIPPED", "Applies only to endpoints limited to specific roles.");

    const allowed = findAllowedCalls(endpoint, identities, baseUrl);
    if ("problem" in allowed) return noAttack(context, "BFLA", "INCONCLUSIVE", allowed.problem);

    // One user per role is enough, because the API should treat everyone in a role the same.
    const attackers = new Map(
      identities.filter((identity) => !hasAllowedRole(endpoint, identity)).map((identity) => [identity.role, identity]),
    );
    const attacks = [...attackers.values()].map(
      (attacker): Attack => ({
        check: "BFLA",
        call: allowed.calls[0],
        token: attacker.token,
        identityId: attacker.id,
        authorization: `${attacker.name}'s token (role: ${attacker.role})`,
        summary: `${attacker.name} (${attacker.role}) used a function meant for: ${endpoint.allowedRoles.join(", ")}.`,
        severity: "HIGH",
        title: `${endpoint.method} ${endpoint.path} does not check the caller's role`,
        remediation: "Check the caller's role on the server for every restricted route. Hiding the button in the UI is not enough.",
      }),
    );

    const [first, ...rest] = attacks;
    if (!first) return noAttack(context, "BFLA", "INCONCLUSIVE", "Needs a test user whose role should be refused.");
    return probeEach(context, [first, ...rest]);
  },
};
