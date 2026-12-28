import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { resolveSafely, type Resolve } from "@/lib/security/address";
import { requireAllowed, SafetyError, type AllowedHost } from "@/lib/security/allowlist";
import type { ApiRequest, ApiResponse, Send } from "./types";

/** The request got no usable response, so its check is inconclusive. */
export class RequestError extends Error {}

export interface ClientOptions {
  allowlist: AllowedHost[];
  /** Shortest gap between the start of two requests. */
  minIntervalMs?: number;
  timeoutMs?: number;
  maxResponseBytes?: number;
  /** Stops the whole scan. */
  signal?: AbortSignal;
  /** Replaced in tests. */
  resolve?: Resolve;
}

/** Creates the only function in RoleProbe that sends requests to a scanned API. */
export function createClient(options: ClientOptions): Send {
  const { allowlist, minIntervalMs = 100, timeoutMs = 10_000, maxResponseBytes = 1024 * 1024 } = options;
  let nextStart = 0;

  return async (request) => {
    const url = new URL(request.url);
    const allowed = requireAllowed(url, allowlist);

    const now = Date.now();
    const start = Math.max(now, nextStart);
    nextStart = start + minIntervalMs;
    if (start > now) await sleep(start - now);

    options.signal?.throwIfAborted();
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
    try {
      const address = await resolveSafely(allowed, options.resolve);
      return await sendTo(address, url, request, signal, maxResponseBytes);
    } catch (error) {
      if (error instanceof SafetyError || error instanceof RequestError) throw error;
      options.signal?.throwIfAborted();
      if (timeout.aborted) throw new RequestError(`No full response within ${timeoutMs / 1000} seconds.`);
      const code = (error as NodeJS.ErrnoException).code;
      throw new RequestError(`The request failed${code ? ` (${code})` : ""}.`);
    }
  };
}

function sendTo(address: string, url: URL, request: ApiRequest, signal: AbortSignal, maxBytes: number): Promise<ApiResponse> {
  const secure = url.protocol === "https:";
  const hostname = url.hostname.replace(/^\[|\]$/g, "");

  return new Promise((resolve, reject) => {
    // node:http never follows redirects, so a redirect cannot lead us to another host.
    const outgoing = (secure ? https : http).request(
      {
        host: address, // the address that was checked, not the name
        port: url.port || undefined,
        path: url.pathname + url.search,
        method: request.method,
        headers: {
          host: url.host,
          accept: "application/json",
          "accept-encoding": "identity",
          "user-agent": "RoleProbe",
          ...(request.token === null ? {} : { authorization: `Bearer ${request.token}` }),
        },
        // Certificates are still checked against the real host name.
        ...(secure && !isIP(hostname) ? { servername: hostname } : {}),
        agent: false,
        signal,
      },
      (incoming) => {
        const chunks: Buffer[] = [];
        let size = 0;
        incoming.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            reject(new RequestError(`The response is larger than ${maxBytes} bytes.`));
            outgoing.destroy();
            return;
          }
          chunks.push(chunk);
        });
        incoming.on("end", () => resolve({ status: incoming.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
        incoming.on("error", reject);
      },
    );
    outgoing.on("error", reject);
    outgoing.end();
  });
}
