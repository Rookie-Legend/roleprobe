import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { verifyToken, type JwtFlaw } from "./auth.ts";
import { createData, type Data, type Employee } from "./data.ts";

export type Mode = "vulnerable" | "fixed";

interface Reply {
  status: number;
  body: unknown;
}

interface Context {
  data: Data;
  user: Employee;
  id: string;
  /** True only in vulnerable mode. Every planted bug depends on this or on `bug` below. */
  vulnerable: boolean;
}

type Route = { method: "GET" | "POST"; path: string } & (
  | { access: "public"; handle: (data: Data) => Reply }
  | {
      access: "authenticated" | "admin";
      /** How this route's access check breaks in vulnerable mode. */
      bug?: JwtFlaw | "no-authentication" | "no-role-check";
      handle: (context: Context) => Reply;
    }
);

const ok = (body: unknown): Reply => ({ status: 200, body });
const fail = (status: number, error: string): Reply => ({ status, body: { error } });

const mayRead = (user: Employee, ownerId: string) => user.role === "admin" || user.id === ownerId;

const directory = (data: Data) => data.employees.map(({ id, name, department }) => ({ id, name, department }));

export const routes: Route[] = [
  { method: "GET", path: "/health", access: "public", handle: () => ok({ status: "ok" }) },
  {
    method: "GET",
    path: "/holidays",
    access: "public",
    handle: () => ok({ holidays: [{ date: "2027-01-01", name: "New Year's Day" }] }),
  },
  {
    method: "GET",
    path: "/employees",
    access: "authenticated",
    bug: "no-authentication", // BUG-1
    handle: ({ data }) => ok({ employees: directory(data) }),
  },
  {
    method: "GET",
    path: "/leave-policy",
    access: "authenticated",
    bug: "skips-signature", // BUG-2
    handle: () => ok({ annualDays: 24, sickDays: 12 }),
  },
  {
    method: "GET",
    path: "/announcements",
    access: "authenticated",
    bug: "accepts-alg-none", // BUG-3
    handle: () => ok({ announcements: [{ id: "1", text: "Internal: office move in March" }] }),
  },
  {
    method: "GET",
    path: "/benefits",
    access: "authenticated",
    bug: "ignores-expiry", // BUG-4
    handle: () => ok({ benefits: ["Health cover", "Training budget"] }),
  },
  {
    method: "GET",
    path: "/employees/{employeeId}",
    access: "authenticated",
    handle: ({ data, user, id }) => {
      const employee = data.employees.find((item) => item.id === id);
      if (!employee) return fail(404, "Employee not found");
      return mayRead(user, employee.id) ? ok(employee) : fail(403, "Forbidden");
    },
  },
  {
    method: "GET",
    path: "/payslips/{payslipId}",
    access: "authenticated",
    handle: ({ data, user, id, vulnerable }) => {
      const payslip = data.payslips.find((item) => item.id === id);
      // BUG-5: vulnerable mode skips the ownership check.
      if (!payslip || !(vulnerable || mayRead(user, payslip.employeeId))) {
        return fail(404, "Payslip not found");
      }
      // The timestamp makes two reads of the same payslip differ slightly.
      return ok({ ...payslip, generatedAt: new Date().toISOString() });
    },
  },
  {
    method: "GET",
    path: "/leave-requests/{leaveRequestId}",
    access: "authenticated",
    handle: ({ data, user, id }) => {
      const request = data.leaveRequests.find((item) => item.id === id);
      // Refuses correctly, but with status 200. Trap for scanners that trust status codes.
      if (!request || !mayRead(user, request.employeeId)) return ok({ error: "Leave request not available" });
      return ok(request);
    },
  },
  {
    method: "GET",
    path: "/admin/salaries",
    access: "admin",
    bug: "no-role-check", // BUG-6
    handle: ({ data }) => ok({ salaries: data.employees.map(({ id, name, salary }) => ({ id, name, salary })) }),
  },
  {
    method: "GET",
    path: "/admin/audit-log",
    access: "admin",
    handle: () => ok({ entries: [{ id: "1", action: "payroll.exported" }] }),
  },
  {
    method: "POST",
    path: "/admin/leave-requests/{leaveRequestId}/approve",
    access: "admin",
    bug: "no-role-check", // BUG-7
    handle: ({ data, id }) => {
      const request = data.leaveRequests.find((item) => item.id === id);
      if (!request) return fail(404, "Leave request not found");
      request.status = "approved";
      return ok(request);
    },
  },
];

/** Returns the ID in the path ("" if the route has none), or null if the path does not match. */
function matchPath(template: string, path: string): string | null {
  const pattern = template.replace(/\{\w+\}/, "([^/]+)");
  const match = new RegExp(`^${pattern}$`).exec(path);
  return match ? (match[1] ?? "") : null;
}

function respond(route: Route, id: string, authorization: string | undefined, data: Data, mode: Mode, secret: string): Reply {
  if (route.access === "public") return route.handle(data);

  const vulnerable = mode === "vulnerable";
  const bug = vulnerable ? route.bug : undefined;
  const jwtFlaw = bug === "no-authentication" || bug === "no-role-check" ? undefined : bug;

  const token = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
  const claims = token ? verifyToken(token, secret, jwtFlaw) : null;
  // The role comes from our own records, never from the token.
  let user = data.employees.find((employee) => employee.id === claims?.sub);

  if (!user && bug === "no-authentication") user = data.employees[0];
  if (!user) return fail(401, "Authentication required");
  if (route.access === "admin" && user.role !== "admin" && bug !== "no-role-check") {
    return fail(403, "Admins only");
  }
  return route.handle({ data, user, id, vulnerable });
}

export function createApp(mode: Mode, secret: string): Server {
  const data = createData();
  const spec = readFileSync(new URL("./openapi.yaml", import.meta.url));

  return createServer((request, response) => {
    const path = (request.url ?? "/").split("?")[0] ?? "/";
    if (request.method === "GET" && path === "/openapi.yaml") {
      response.writeHead(200, { "content-type": "application/yaml" }).end(spec);
      return;
    }

    let reply = fail(404, "Not found");
    for (const route of routes) {
      const id = route.method === request.method ? matchPath(route.path, path) : null;
      if (id !== null) {
        reply = respond(route, id, request.headers.authorization, data, mode, secret);
        break;
      }
    }
    response.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
  });
}
