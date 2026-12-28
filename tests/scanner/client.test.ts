import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, RequestError, type ClientOptions } from "@/lib/scanner/client";
import { parseAllowlist, SafetyError } from "@/lib/security/allowlist";
import { serve } from "@/tests/helpers/servers";

type Running = Awaited<ReturnType<typeof serve>>;
let other: Running;
let api: Running;
let otherHits = 0;
let lastHeaders: Record<string, unknown> = {};

beforeAll(async () => {
  other = await serve((_request, response) => {
    otherHits++;
    response.end("secret");
  });
  api = await serve((request, response) => {
    lastHeaders = request.headers;
    if (request.url === "/redirect") response.writeHead(302, { location: other.url }).end();
    else if (request.url === "/large") response.end("x".repeat(5_000));
    else if (request.url === "/stall") response.write("partial"); // never finishes
    else response.end("{}");
  });
});
afterAll(() => {
  api.close();
  other.close();
});

const portOf = (url: string) => new URL(url).port;
const client = (options: Partial<ClientOptions> = {}) =>
  createClient({ allowlist: parseAllowlist(`127.0.0.1:${portOf(api.url)}+private`), minIntervalMs: 0, ...options });
const get = (url: string, token: string | null = null) => ({ method: "GET", url, token }) as const;

describe("scanner client", () => {
  it("sends the token only when there is one", async () => {
    await client()(get(`${api.url}/ok`, "abc"));
    expect(lastHeaders.authorization).toBe("Bearer abc");
    await client()(get(`${api.url}/ok`));
    expect(lastHeaders).not.toHaveProperty("authorization");
  });

  it("does not contact a host that is not on the allowlist", async () => {
    await expect(client()(get(other.url))).rejects.toThrow(SafetyError);
    expect(otherHits).toBe(0);
  });

  it("does not follow redirects", async () => {
    expect((await client()(get(`${api.url}/redirect`))).status).toBe(302);
    expect(otherHits).toBe(0);
  });

  it("connects to the address it checked and looks the name up only once per request", async () => {
    const port = portOf(api.url);
    let lookups = 0;
    const send = client({
      allowlist: parseAllowlist(`rebind.test:${port}+private`),
      // Answers safely once, then with the metadata address, like a rebinding attack.
      resolve: async () => (lookups++ === 0 ? ["127.0.0.1"] : ["169.254.169.254"]),
    });
    expect((await send(get(`http://rebind.test:${port}/ok`))).status).toBe(200);
    expect(lookups).toBe(1);
    expect(lastHeaders.host).toBe(`rebind.test:${port}`);
    await expect(send(get(`http://rebind.test:${port}/ok`))).rejects.toThrow(SafetyError);
  });

  it("gives up on large and unfinished responses", async () => {
    await expect(client({ maxResponseBytes: 1_000 })(get(`${api.url}/large`))).rejects.toThrow(RequestError);
    await expect(client({ timeoutMs: 100 })(get(`${api.url}/stall`))).rejects.toThrow("within 0.1 seconds");
  });

  it("spaces requests out, even when they are sent together", async () => {
    const send = client({ minIntervalMs: 40 });
    const start = performance.now();
    await Promise.all([1, 2, 3, 4].map(() => send(get(`${api.url}/ok`))));
    expect(performance.now() - start).toBeGreaterThanOrEqual(115);
  });

  it("stops when the scan is stopped", async () => {
    const signal = AbortSignal.abort(new Error("stopped"));
    await expect(client({ signal })(get(`${api.url}/ok`))).rejects.toThrow("stopped");
  });
});
