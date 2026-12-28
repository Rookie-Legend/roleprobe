import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "@/demo-api/app";
import { GET as getReport } from "@/app/api/scans/[id]/report/route";
import { checks } from "@/lib/checks";
import { getDb } from "@/lib/db";
import { createIdentity, identitySchema } from "@/lib/identities";
import { policyColumns, type PolicyInput } from "@/lib/policy";
import { createProject } from "@/lib/projects";
import { executeScan, ScanBusyError, startScan } from "@/lib/scans";
import { SafetyError } from "@/lib/security/allowlist";
import { DEMO_SECRET, demoEndpoints, demoIdentities } from "@/tests/helpers/demo";
import { listen } from "@/tests/helpers/servers";

const db = getDb();
const server = createApp("vulnerable", DEMO_SECRET);
const folder = mkdtempSync(join(tmpdir(), "roleprobe-"));
const identities = demoIdentities();
let projectId = "";

beforeAll(async () => {
  const baseUrl = await listen(server);
  vi.stubEnv("SCAN_ALLOWED_HOSTS", `${new URL(baseUrl).host}+private`);
  vi.stubEnv("TOKEN_KEY_FILE", join(folder, "token.key"));

  projectId = await createProject({ name: "Scan test", baseUrl, spec: readFileSync("demo-api/openapi.yaml", "utf8") });
  for (const { method, path, policy, allowedRoles, resourceType } of demoEndpoints()) {
    await db.endpoint.updateMany({
      where: { projectId, method, path },
      data: policyColumns({ policy, allowedRoles, resourceType } as PolicyInput),
    });
  }
  for (const { name, role, token, expiredToken, resources } of identities) {
    await createIdentity(projectId, identitySchema.parse({ name, role, token, expiredToken, resources }));
  }
});

afterAll(async () => {
  await db.project.deleteMany({ where: { id: projectId } });
  await db.$disconnect();
  server.close();
  rmSync(folder, { recursive: true });
  vi.unstubAllEnvs();
});

describe("scans", () => {
  it("saves results and findings without ever storing a readable token", async () => {
    const scanId = await startScan(projectId, false);
    await expect(startScan(projectId, false)).rejects.toThrow(ScanBusyError);
    await executeScan(scanId!, 0);

    const scan = await db.scan.findUniqueOrThrow({
      where: { id: scanId! },
      include: { checkResults: { include: { finding: true, endpoint: true } } },
    });
    expect(scan).toMatchObject({ status: "COMPLETED", error: null });
    expect(scan.checkResults).toHaveLength(12 * checks.length);
    const flagged = scan.checkResults.filter((result) => result.check === "MISSING_TOKEN" && result.outcome === "FLAGGED");
    expect(flagged.map((result) => result.endpoint.path)).toEqual(["/employees"]);
    expect(flagged[0]?.finding).toMatchObject({ severity: "HIGH", confidence: "HIGH", request: { authorization: "none" } });

    const response = await getReport(new Request("http://localhost"), { params: Promise.resolve({ id: scanId! }) });
    const report = await response.text();
    expect(response.headers.get("content-disposition")).toContain(".md");
    expect(report).toContain("/employees works without logging in");

    const saved = JSON.stringify([scan, report, await db.identity.findMany({ where: { projectId } })]);
    for (const { token, expiredToken } of identities) {
      expect(saved).not.toContain(token);
      expect(saved).not.toContain(expiredToken);
    }
  });

  it("refuses a project whose host is not on the allowlist", async () => {
    const other = await createProject({ name: "Other", baseUrl: "http://example.com", spec: readFileSync("demo-api/openapi.yaml", "utf8") });
    try {
      await expect(startScan(other, false)).rejects.toThrow(SafetyError);
      expect(await db.scan.count({ where: { projectId: other } })).toBe(0);
    } finally {
      await db.project.delete({ where: { id: other } });
    }
  });
});

it("refuses tokens that could add extra headers", () => {
  const parse = (token: string) => identitySchema.safeParse({ name: "a", role: "b", token });
  expect(parse("abc\r\nx-admin: 1").success).toBe(false);
  expect(parse("Bearer abc").data?.token).toBe("abc");
});
