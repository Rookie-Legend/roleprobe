import { afterAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { getDb } from "@/lib/db";

const db = getDb();
afterAll(() => db.$disconnect());

describe("database", () => {
  it("is reported as up by the health route", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "up" });
  });

  it("deletes everything under a project when the project is deleted", async () => {
    const project = await db.project.create({
      data: {
        name: "cascade test",
        baseUrl: "http://localhost",
        openApiSpec: {},
        identities: {
          create: {
            name: "alice",
            role: "employee",
            encryptedToken: "not-a-real-token",
            ownedResources: { create: { resourceType: "payslip", resourceId: "1" } },
          },
        },
        endpoints: { create: { method: "GET", path: "/payslips/{id}" } },
      },
      include: { identities: true },
    });
    const identityId = project.identities[0]?.id;
    expect(identityId).toBeDefined();
    expect(await db.ownedResource.count({ where: { identityId } })).toBe(1);

    await db.project.delete({ where: { id: project.id } });

    expect(await db.identity.count({ where: { projectId: project.id } })).toBe(0);
    expect(await db.endpoint.count({ where: { projectId: project.id } })).toBe(0);
    expect(await db.ownedResource.count({ where: { identityId } })).toBe(0);
  });
});
