import type { z } from "zod";

const MAX_BODY_BYTES = 5 * 1024 * 1024;

export const errorResponse = (status: number, error: string) => Response.json({ error }, { status });

/**
 * Reads and validates a JSON body. Returns a Response if it should be refused.
 *
 * The content type check matters for security: another website can make your browser
 * send a plain text POST to localhost, but a JSON one needs permission we never give.
 */
export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T> | Response> {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") return errorResponse(415, "Send JSON.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return errorResponse(413, "The request is larger than 5 MB.");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "The request is not valid JSON.");
  }
  const result = schema.safeParse(body);
  return result.success ? result.data : errorResponse(400, result.error.issues[0]?.message ?? "Invalid request.");
}
