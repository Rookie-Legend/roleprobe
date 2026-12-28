import { describe, expect, it } from "vitest";
import { algNone } from "@/lib/checks/alg-none";
import { bfla } from "@/lib/checks/bfla";
import { bola } from "@/lib/checks/bola";
import { expiredToken } from "@/lib/checks/expired-token";
import { missingToken } from "@/lib/checks/missing-token";
import { tamperedToken } from "@/lib/checks/tampered-token";
import { readJwt } from "@/lib/scanner/jwt";
import type { ApiResponse, Check, ScanEndpoint, ScanIdentity } from "@/lib/scanner/types";
import { demoIdentities } from "@/tests/helpers/demo";
import { flagged, scanDemo } from "@/tests/helpers/scan";

const checks = [missingToken, tamperedToken, algNone, expiredToken, bola, bfla];

describe("the demo API", () => {
  it("has exactly its planted bugs flagged in vulnerable mode", async () => {
    const reports = await scanDemo("vulnerable", checks);
    expect(flagged(reports)).toEqual([
      "ALG_NONE GET /announcements",
      "BFLA GET /admin/salaries",
      "BFLA POST /admin/leave-requests/{leaveRequestId}/approve",
      "BOLA GET /payslips/{payslipId}",
      "EXPIRED_TOKEN GET /benefits",
      "MISSING_TOKEN GET /employees",
      "TAMPERED_TOKEN GET /leave-policy",
    ]);
  });

  it("has no findings and no unclear results in fixed mode", async () => {
    const reports = await scanDemo("fixed", checks);
    expect(reports.filter(({ outcome }) => outcome === "FLAGGED" || outcome === "INCONCLUSIVE")).toEqual([]);
  });
});

// Small made-up APIs for cases the demo API does not cover.
const identities = demoIdentities();
const [admin, alice, bob] = identities as [ScanIdentity, ScanIdentity, ScanIdentity];
const payslips: ScanEndpoint = {
  id: "payslips",
  method: "GET",
  path: "/payslips/{payslipId}",
  policy: "OWNER",
  allowedRoles: ["admin"],
  resourceType: "payslip",
};
const reply = (status: number, body: unknown): ApiResponse => ({ status, body: JSON.stringify(body) });
const slip = (id: string) => reply(200, { id, currency: "INR", status: "paid", country: "IN" });

const run = (check: Check, respond: (token: string | null, url: string) => ApiResponse, options: { endpoint?: ScanEndpoint; users?: ScanIdentity[] } = {}) =>
  check.run({
    endpoint: options.endpoint ?? payslips,
    identities: options.users ?? identities,
    baseUrl: "http://api.test",
    send: async ({ token, url }) => respond(token, url),
  });

describe("one bug, one finding", () => {
  it.each([tamperedToken, algNone, bola])("$type leaves an endpoint that ignores tokens to the missing token check", async (check) => {
    const respond = (_token: string | null, url: string) => slip(url.split("/").at(-1)!);
    expect((await run(check, respond)).outcome).toBe("INCONCLUSIVE");
    expect((await run(missingToken, respond)).outcome).toBe("FLAGGED");
  });
});

describe("JWT checks", () => {
  it.each([tamperedToken, algNone])("$type is skipped when the token is not a JWT", async (check) => {
    const users = identities.map((identity) => ({ ...identity, token: `opaque-${identity.id}` }));
    expect((await run(check, () => slip("101"), { users })).outcome).toBe("SKIPPED");
  });

  it("send tokens that differ from the original only where intended", async () => {
    const original = readJwt(alice.token)!;
    const sentBy = async (check: Check) => {
      const tokens: (string | null)[] = [];
      await run(check, (token) => (tokens.push(token), token === alice.token ? slip("101") : reply(401, {})));
      return readJwt(tokens.find((token) => token !== alice.token)!)!;
    };
    expect(await sentBy(tamperedToken)).toEqual({ ...original, payload: { ...original.payload, roleprobe: "tampered" } });
    expect(await sentBy(algNone)).toEqual({ header: { ...original.header, alg: "none" }, payload: original.payload, signature: "" });
  });
});

describe("BOLA", () => {
  it("does not flag an API that ignores the ID and returns the caller's own record", async () => {
    const own = new Map([[alice.token, "101"], [bob.token, "102"]]);
    const respond = (token: string | null) => (token ? slip(own.get(token) ?? "") : reply(401, {}));
    const report = await run(bola, respond);
    expect(report).toMatchObject({ outcome: "INCONCLUSIVE", reason: expect.stringContaining("different record") });
  });

  it("does not count a shared record or an allowed role as an attack", async () => {
    const respond = (token: string | null, url: string) => (token ? slip(url.split("/").at(-1)!) : reply(401, {}));
    const sharing = [alice, { ...bob, resources: alice.resources }];
    expect((await run(bola, respond, { users: sharing })).outcome).toBe("INCONCLUSIVE");
    expect((await run(bola, respond, { users: [admin, alice] })).outcome).toBe("INCONCLUSIVE");
    expect((await run(bola, respond, { users: [alice, bob] })).outcome).toBe("FLAGGED");
  });
});

describe("BFLA", () => {
  const endpoint: ScanEndpoint = { ...payslips, path: "/reports", policy: "ROLES", resourceType: null };
  const manager = { ...bob, id: "manager", role: "manager", token: "manager-token" };

  it("tries every role that should be refused", async () => {
    const respond = (token: string | null) => (token === admin.token || token === manager.token ? slip("1") : reply(403, {}));
    const report = await run(bfla, respond, { endpoint, users: [admin, alice, manager] });
    expect(report).toMatchObject({ outcome: "FLAGGED", identityId: "manager" });
  });

  it("is not a clean pass when one role's result is unclear", async () => {
    const respond = (token: string | null) =>
      token === admin.token ? slip("1") : token === manager.token ? reply(500, {}) : reply(403, {});
    expect((await run(bfla, respond, { endpoint, users: [admin, alice, manager] })).outcome).toBe("INCONCLUSIVE");
  });

  it("is inconclusive without a user to refuse", async () => {
    expect((await run(bfla, () => slip("1"), { endpoint, users: [admin] })).outcome).toBe("INCONCLUSIVE");
  });
});
