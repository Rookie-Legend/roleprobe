export interface Jwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

function decode(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Reads a JWT without checking its signature. Returns null if the token is not a JWT. */
export function readJwt(token: string): Jwt | null {
  const [headerPart, payloadPart, signature, ...extra] = token.split(".");
  if (!headerPart || !payloadPart || signature === undefined || extra.length > 0) return null;
  const header = decode(headerPart);
  const payload = decode(payloadPart);
  return header && payload && typeof header.alg === "string" ? { header, payload, signature } : null;
}

export function writeJwt({ header, payload, signature }: Jwt): string {
  return `${encode(header)}.${encode(payload)}.${signature}`;
}
