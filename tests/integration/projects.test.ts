import { readFileSync } from "node:fs";
import { afterAll, describe, expect, it } from "vitest";
import { PATCH } from "@/app/api/endpoints/[id]/route";
import { POST } from "@/app/api/projects/route";
import { getDb } from "@/lib/db";

const db = getDb();
const created: string[] = [];
afterAll(async () => {
  await db.project.deleteMany({ where: { id: { in: created } } });
  await db.$disconnect();
});

const demoSpec = readFileSync("demo-api/openapi.yaml", "utf8");

const request = (method: string, body: unknown, contentType = "application/json") =>
  new Request("http://localhost", { method, headers: { "content-type": contentType }, body: JSON.stringify(body) });

async function importDemo(): Promise<string> {
  const response = await POST(request("POST", { name: "Demo", baseUrl: "http://localhost:4000/", spec: demoSpec }));
  expect(response.status).toBe(201);
  const { id } = (await response.json()) as { id: string };
  created.push(id);
  return id;
}

describe("POST /api/projects", () => {
  it("saves the project with every endpoint waiting for review", async () => {
    const id = await importDemo();
    const project = await db.project.findUniqueOrThrow({ where: { id }, include: { endpoints: true } });
    expect(project.baseUrl).toBe("http://localhost:4000");
    expect(project.endpoints).toHaveLength(12);
    expect(project.endpoints.every((endpoint) => endpoint.policy === null)).toBe(true);
  });

  it.each([
    ["a missing name", { name: " " }],
    ["a non-HTTP URL", { baseUrl: "file:///etc/passwd" }],
    ["a login in the URL", { baseUrl: "http://user:pass@localhost" }],
    ["an unusable file", { spec: "hello" }],
  ])("refuses %s", async (_name, change) => {
    const body = { name: "Demo", baseUrl: "http://localhost:4000", spec: demoSpec, ...change };
    const response = await POST(request("POST", body));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: expect.any(String) });
  });

  it("refuses the plain text requests other websites could send", async () => {
    const body = { name: "Demo", baseUrl: "http://localhost:4000", spec: demoSpec };
    expect((await POST(request("POST", body, "text/plain"))).status).toBe(415);
  });
});

describe("PATCH /api/endpoints/:id", () => {
  const patch = (id: string, body: unknown) => PATCH(request("PATCH", body), { params: Promise.resolve({ id }) });

  it("saves a policy and clears fields left over from the previous one", async () => {
    const projectId = await importDemo();
    const { id } = await db.endpoint.findFirstOrThrow({ where: { projectId, path: "/payslips/{payslipId}" } });

    const owner = { policy: "OWNER", resourceType: "payslip", allowedRoles: ["admin", "admin"] };
    expect(await (await patch(id, owner)).json()).toEqual({ ...owner, allowedRoles: ["admin"] });
    expect(await (await patch(id, { policy: "PUBLIC" })).json()).toEqual({
      policy: "PUBLIC",
      allowedRoles: [],
      resourceType: null,
    });
  });

  it("refuses policies that make no sense", async () => {
    const projectId = await importDemo();
    const { id } = await db.endpoint.findFirstOrThrow({ where: { projectId, path: "/employees" } });
    expect((await patch(id, { policy: "OWNER", resourceType: "employee", allowedRoles: [] })).status).toBe(400);
    expect((await patch(id, { policy: "ROLES", allowedRoles: [] })).status).toBe(400);
    expect((await patch("missing", { policy: "PUBLIC" })).status).toBe(404);
  });
});
