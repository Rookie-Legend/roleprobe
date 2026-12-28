import { z } from "zod";
import { pathParameters } from "@/lib/openapi/path";

const name = z.string().trim().min(1).max(100);
const roles = z.array(name).max(50).transform((list) => [...new Set(list)]);

/** Who should be allowed to call an endpoint. Each choice accepts only the fields it needs. */
export const policySchema = z.discriminatedUnion("policy", [
  z.strictObject({ policy: z.literal("PUBLIC") }),
  z.strictObject({ policy: z.literal("AUTHENTICATED") }),
  z.strictObject({
    policy: z.literal("OWNER"),
    resourceType: name,
    /** Roles that may read every record, such as admins. Can be empty. */
    allowedRoles: roles,
  }),
  z.strictObject({
    policy: z.literal("ROLES"),
    allowedRoles: roles.refine((list) => list.length > 0, "Enter at least one role."),
  }),
]);

export type PolicyInput = z.infer<typeof policySchema>;

/** Turns a policy into database columns, clearing any left over from a previous choice. */
export function policyColumns(input: PolicyInput) {
  return {
    policy: input.policy,
    allowedRoles: "allowedRoles" in input ? input.allowedRoles : [],
    resourceType: input.policy === "OWNER" ? input.resourceType : null,
  };
}

/** "Owner only" needs an ID in the path, or there is no record to own. */
export function policyFitsPath(input: PolicyInput, path: string): boolean {
  return input.policy !== "OWNER" || pathParameters(path).length > 0;
}
