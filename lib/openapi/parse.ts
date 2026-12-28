import { parse as parseYaml } from "yaml";
import { z } from "zod";

/** The methods RoleProbe can test. HEAD, OPTIONS and TRACE are ignored. */
export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export interface ParsedEndpoint {
  method: HttpMethod;
  path: string;
  summary: string | null;
  /** What the file says about login. Null means it says nothing, which is not the same as public. */
  requiresLogin: boolean | null;
}

export interface ParsedSpec {
  document: Record<string, unknown>;
  endpoints: ParsedEndpoint[];
}

/** A problem with the user's file. The message is safe to show them. */
export class OpenApiError extends Error {}

const securitySchema = z.array(z.record(z.string(), z.unknown())).optional();

const documentSchema = z.looseObject({
  openapi: z.string().regex(/^3\./),
  security: securitySchema,
  paths: z.record(z.string(), z.looseObject({ $ref: z.string().optional() })),
});

const operationSchema = z.looseObject({
  summary: z.string().optional(),
  security: securitySchema,
});

function readDocument(text: string): unknown {
  try {
    // JSON is valid YAML, so one parser reads both. It also limits alias expansion ("billion laughs").
    // The JSON round trip rejects circular aliases and leaves only values the database can store.
    const json = JSON.stringify(parseYaml(text, { logLevel: "silent" }));
    if (json.includes("\\u0000")) throw new Error("null character");
    return JSON.parse(json);
  } catch {
    throw new OpenApiError("The file is not valid JSON or YAML.");
  }
}

function requiresLogin(security: z.infer<typeof securitySchema>): boolean | null {
  if (!security) return null;
  // Entries are alternatives. An empty list, or an empty entry, means no login is needed.
  return security.length > 0 && security.every((entry) => Object.keys(entry).length > 0);
}

export function parseOpenApi(text: string): ParsedSpec {
  const parsed = documentSchema.safeParse(readDocument(text));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join(".") || "document";
    throw new OpenApiError(`This is not a valid OpenAPI 3 file. Check "${field}".`);
  }
  const document = parsed.data;

  const endpoints: ParsedEndpoint[] = [];
  for (const [path, pathItem] of Object.entries(document.paths)) {
    if (path.startsWith("x-")) continue; // Extensions are not paths.
    if (!path.startsWith("/")) throw new OpenApiError(`Path "${path}" must start with "/".`);
    // Skipping it silently would leave endpoints untested without anyone knowing.
    if (pathItem.$ref) throw new OpenApiError(`Path "${path}" uses $ref, which is not supported.`);

    for (const method of HTTP_METHODS) {
      const rawOperation = pathItem[method.toLowerCase()];
      if (rawOperation === undefined) continue;
      const operation = operationSchema.safeParse(rawOperation);
      if (!operation.success) throw new OpenApiError(`${method} ${path} is not a valid operation.`);

      endpoints.push({
        method,
        path,
        summary: operation.data.summary ?? null,
        // An operation's own setting replaces the file's default.
        requiresLogin: requiresLogin(operation.data.security ?? document.security),
      });
    }
  }
  if (endpoints.length === 0) throw new OpenApiError("The file has no endpoints to test.");

  return { document, endpoints };
}
