import { pathParameters, suggestResourceType } from "@/lib/openapi/path";
import type { ScanEndpoint, ScanIdentity } from "./types";

/** Builds a URL on the API being scanned. IDs are escaped, so they cannot change its path. */
export function buildUrl(baseUrl: string, path: string, values: Map<string, string>): string {
  const filled = path.replace(/\{([^{}]+)\}/g, (_match, name: string) => {
    const value = values.get(name);
    if (!value || value === "." || value === "..") throw new Error(`No usable value for {${name}}`);
    return encodeURIComponent(value);
  });
  return baseUrl + filled;
}

/** The kind of record each path parameter stands for. */
function parameterTypes(endpoint: ScanEndpoint): [name: string, type: string][] {
  const names = pathParameters(endpoint.path);
  return names.map((name, index) => {
    const upToHere = endpoint.path.slice(0, endpoint.path.indexOf(`{${name}}`) + name.length + 2);
    const isLast = index === names.length - 1;
    return [name, (isLast && endpoint.resourceType) || (suggestResourceType(upToHere) ?? name)];
  });
}

const ownedId = (identity: ScanIdentity, type: string) => identity.resources.find((item) => item.type === type)?.id;

export interface AllowedCall {
  caller: ScanIdentity;
  url: string;
  /** The ID in the last path parameter, or null if the path has none. */
  recordId: string | null;
}

/** Whether this user should be able to reach an owner-only record without owning it, or use a role-only endpoint. */
export const hasAllowedRole = (endpoint: ScanEndpoint, identity: ScanIdentity) => endpoint.allowedRoles.includes(identity.role);

/**
 * Lists users who should be allowed to call this endpoint, each with a URL that should work for them.
 * For an owner-only endpoint, that means each owner with their own record.
 */
export function findAllowedCalls(
  endpoint: ScanEndpoint,
  identities: ScanIdentity[],
  baseUrl: string,
): { calls: [AllowedCall, ...AllowedCall[]] } | { problem: string } {
  const types = parameterTypes(endpoint);

  const callers = identities.filter((identity) => {
    if (endpoint.policy === "ROLES") return hasAllowedRole(endpoint, identity);
    if (endpoint.policy === "OWNER") return types.every(([, type]) => ownedId(identity, type) !== undefined);
    return true;
  });

  const calls: AllowedCall[] = [];
  for (const caller of callers) {
    const values = new Map<string, string>();
    for (const [name, type] of types) {
      // Prefer the caller's own record. An admin may only have other people's to work with.
      const id = [caller, ...identities].map((identity) => ownedId(identity, type)).find((value) => value !== undefined);
      if (id === undefined) return { problem: `No test user owns a "${type}" record to use for {${name}}.` };
      values.set(name, id);
    }
    calls.push({ caller, url: buildUrl(baseUrl, endpoint.path, values), recordId: [...values.values()].at(-1) ?? null });
  }

  const [first, ...rest] = calls;
  if (first) return { calls: [first, ...rest] };
  if (endpoint.policy === "OWNER") return { problem: `No test user owns a "${endpoint.resourceType}" record.` };
  if (endpoint.policy === "ROLES") return { problem: `No test user has the role ${endpoint.allowedRoles.join(" or ")}.` };
  return { problem: "There are no test users." };
}
