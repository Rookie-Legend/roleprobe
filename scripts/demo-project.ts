// Sets up the demo API as a project, using the same API routes as the UI.
// Needs the Docker Compose stack to be running.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const APP = "http://localhost:3000";

export const compose = (args: string[], env: Record<string, string> = {}) =>
  execFileSync("docker", ["compose", ...args], { env: { ...process.env, ...env }, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

export async function call<T>(method: string, path: string, body: unknown = {}): Promise<T> {
  const response = await fetch(APP + path, {
    method,
    // Scripts pause for Docker, so don't reuse connections that may have closed meanwhile.
    headers: { "content-type": "application/json", connection: "close" },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

interface DemoUser {
  name: string;
  role: string;
  token: string;
  expiredToken: string;
  owns: Record<string, string[]>;
}

const owner = (resourceType: string) => ({ policy: "OWNER", resourceType, allowedRoles: ["admin"] });

/** The intended access rules, as described in demo-api/openapi.yaml. */
function intendedPolicy(path: string) {
  if (path === "/health" || path === "/holidays") return { policy: "PUBLIC" };
  if (path.startsWith("/admin/")) return { policy: "ROLES", allowedRoles: ["admin"] };
  if (path.startsWith("/employees/")) return owner("employee");
  if (path.startsWith("/payslips/")) return owner("payslip");
  if (path.startsWith("/leave-requests/")) return owner("leaveRequest");
  return { policy: "AUTHENTICATED" };
}

/** Creates a project with every endpoint reviewed and all three demo users. Returns its ID. */
export async function createDemoProject(name: string): Promise<string> {
  const { id } = await call<{ id: string }>("POST", "/api/projects", {
    name,
    baseUrl: "http://demo-api:4000",
    spec: readFileSync(new URL("../demo-api/openapi.yaml", import.meta.url), "utf8"),
  });
  const { endpoints } = await call<{ endpoints: { id: string; path: string }[] }>("GET", `/api/projects/${id}`);
  for (const endpoint of endpoints) await call("PATCH", `/api/endpoints/${endpoint.id}`, intendedPolicy(endpoint.path));

  const users = JSON.parse(compose(["exec", "-T", "demo-api", "node", "tokens.ts"])) as DemoUser[];
  for (const { owns, ...user } of users) {
    const resources = Object.entries(owns).flatMap(([type, ids]) => ids.map((recordId) => ({ type, id: recordId })));
    await call("POST", `/api/projects/${id}/identities`, { ...user, resources });
  }
  return id;
}
