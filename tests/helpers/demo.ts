import { readFileSync } from "node:fs";
import { signToken } from "@/demo-api/auth";
import { createData } from "@/demo-api/data";
import { parseOpenApi } from "@/lib/openapi/parse";
import type { ScanEndpoint, ScanIdentity } from "@/lib/scanner/types";

export const DEMO_SECRET = "test-secret";

type Rule = Pick<ScanEndpoint, "policy"> & Partial<Pick<ScanEndpoint, "allowedRoles" | "resourceType">>;
const owner = (resourceType: string): Rule => ({ policy: "OWNER", resourceType, allowedRoles: ["admin"] });
const adminOnly: Rule = { policy: "ROLES", allowedRoles: ["admin"] };

/** The access rules a careful user would set after reading the demo API's file. */
const rules: Record<string, Rule> = {
  "/health": { policy: "PUBLIC" },
  "/holidays": { policy: "PUBLIC" },
  "/employees": { policy: "AUTHENTICATED" },
  "/leave-policy": { policy: "AUTHENTICATED" },
  "/announcements": { policy: "AUTHENTICATED" },
  "/benefits": { policy: "AUTHENTICATED" },
  "/employees/{employeeId}": owner("employee"),
  "/payslips/{payslipId}": owner("payslip"),
  "/leave-requests/{leaveRequestId}": owner("leaveRequest"),
  "/admin/salaries": adminOnly,
  "/admin/audit-log": adminOnly,
  "/admin/leave-requests/{leaveRequestId}/approve": adminOnly,
};

export function demoEndpoints(): ScanEndpoint[] {
  return parseOpenApi(readFileSync("demo-api/openapi.yaml", "utf8")).endpoints.map(({ method, path }) => {
    const rule = rules[path];
    if (!rule) throw new Error(`No access rule for ${path}`);
    return { id: `${method} ${path}`, method, path, allowedRoles: [], resourceType: null, ...rule };
  });
}

export function demoIdentities(): ScanIdentity[] {
  const now = Math.floor(Date.now() / 1000);
  const data = createData();
  const owned = (type: string, records: { id: string; employeeId: string }[], employeeId: string) =>
    records.filter((record) => record.employeeId === employeeId).map(({ id }) => ({ type, id }));

  return data.employees.map(({ id, name, role }) => ({
    id: `identity-${id}`,
    name,
    role,
    token: signToken({ sub: id, role, exp: now + 3600 }, DEMO_SECRET),
    expiredToken: signToken({ sub: id, role, exp: now - 3600 }, DEMO_SECRET),
    resources: [
      { type: "employee", id },
      ...owned("payslip", data.payslips, id),
      ...owned("leaveRequest", data.leaveRequests, id),
    ],
  }));
}
