import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { createApp, routes, type Mode } from "@/demo-api/app";
import { signToken } from "@/demo-api/auth";

const SECRET = "test-secret";
const now = Math.floor(Date.now() / 1000);

const tokenFor = (sub: string, role: string, exp = now + 3600) => signToken({ sub, role, exp }, SECRET);
const admin = tokenFor("1", "admin");
const alice = tokenFor("2", "employee");
const bob = tokenFor("3", "employee");
const expired = tokenFor("2", "employee", now - 3600);

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const [header, , signature] = alice.split(".");
// Alice's signature on claims that say she is the admin.
const tampered = `${header}.${encode({ sub: "1", role: "admin", exp: now + 3600 })}.${signature}`;
const algNone = `${encode({ alg: "none", typ: "JWT" })}.${encode({ sub: "2", role: "employee", exp: now + 3600 })}.`;

describe.each<Mode>(["vulnerable", "fixed"])("demo API in %s mode", (mode) => {
  const server = createApp(mode, SECRET);
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  async function send(path: string, token?: string, method = "GET") {
    const headers = token ? { authorization: `Bearer ${token}` } : undefined;
    const response = await fetch(baseUrl + path, { method, headers });
    return { status: response.status, body: await response.json() };
  }

  const attacks = [
    { bug: "BUG-1 missing token", path: "/employees", token: undefined, refusal: 401 },
    { bug: "BUG-2 tampered token", path: "/leave-policy", token: tampered, refusal: 401 },
    { bug: "BUG-3 alg none", path: "/announcements", token: algNone, refusal: 401 },
    { bug: "BUG-4 expired token", path: "/benefits", token: expired, refusal: 401 },
    { bug: "BUG-5 BOLA", path: "/payslips/101", token: bob, refusal: 404 },
    { bug: "BUG-6 BFLA", path: "/admin/salaries", token: alice, refusal: 403 },
    { bug: "BUG-7 BFLA", path: "/admin/leave-requests/202/approve", token: alice, refusal: 403, method: "POST" },
  ];

  it.each(attacks)("$bug is present only in vulnerable mode", async ({ path, token, refusal, method }) => {
    const { status } = await send(path, token, method);
    expect(status).toBe(mode === "vulnerable" ? 200 : refusal);
  });

  // Keeps the answer key honest: each JWT bug must break one rule on one route.
  it("has no JWT bugs beyond the planted ones", async () => {
    const planted: Record<string, string> = {
      "/leave-policy": "tampered",
      "/announcements": "algNone",
      "/benefits": "expired",
    };
    const secured = routes.filter((route) => route.access !== "public" && route.method === "GET" && route.path !== "/employees");
    for (const route of secured) {
      const path = route.path.replace("{employeeId}", "2").replace("{payslipId}", "101").replace("{leaveRequestId}", "201");
      expect((await send(path)).status, `${path} without a token`).toBe(401);
      for (const [name, token] of Object.entries({ tampered, algNone, expired })) {
        const accepted = mode === "vulnerable" && planted[path] === name;
        expect((await send(path, token)).status, `${path} with ${name}`).toBe(accepted ? 200 : 401);
      }
    }
  });

  it("lets allowed users in", async () => {
    for (const path of ["/employees", "/leave-policy", "/announcements", "/benefits", "/employees/2", "/payslips/101"]) {
      expect((await send(path, alice)).status, path).toBe(200);
    }
    for (const path of ["/admin/salaries", "/admin/audit-log", "/employees/2", "/payslips/101"]) {
      expect((await send(path, admin)).status, path).toBe(200);
    }
    expect((await send("/admin/leave-requests/201/approve", admin, "POST")).status).toBe(200);
  });

  it("behaves correctly on the false alarm traps", async () => {
    expect((await send("/health")).status).toBe(200);
    expect((await send("/holidays")).status).toBe(200);
    expect((await send("/employees/2", bob)).status).toBe(403);
    expect((await send("/admin/audit-log", bob)).status).toBe(403);
    expect(await send("/leave-requests/201", bob)).toEqual({
      status: 200,
      body: { error: "Leave request not available" },
    });
    expect((await send("/leave-requests/201", alice)).body).toMatchObject({ id: "201", employeeId: "2" });
  });
});

it("documents exactly the routes that exist, with the right login requirement", () => {
  const spec = parse(readFileSync("demo-api/openapi.yaml", "utf8")) as {
    paths: Record<string, Record<string, { security?: unknown[] }>>;
  };
  const documented = Object.entries(spec.paths).flatMap(([path, operations]) =>
    Object.entries(operations).map(
      ([method, operation]) => `${method.toUpperCase()} ${path} ${operation.security?.length === 0 ? "public" : "secured"}`,
    ),
  );
  const actual = routes.map(({ method, path, access }) => `${method} ${path} ${access === "public" ? "public" : "secured"}`);
  expect(documented.sort()).toEqual(actual.sort());
});
