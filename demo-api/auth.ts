import { createHmac, timingSafeEqual } from "node:crypto";

export interface Claims {
  sub: string;
  role: string;
  exp: number;
}

/** The one JWT rule a vulnerable route forgets to enforce. */
export type JwtFlaw = "skips-signature" | "accepts-alg-none" | "ignores-expiry";

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

const hmac = (input: string, secret: string) => createHmac("sha256", secret).update(input).digest();

export function signToken(claims: Claims, secret: string): string {
  const input = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}`;
  return `${input}.${hmac(input, secret).toString("base64url")}`;
}

function decode(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString());
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Returns the claims of a valid token, or null. Pass a flaw to switch off exactly one rule. */
export function verifyToken(token: string, secret: string, flaw?: JwtFlaw): Claims | null {
  const [headerPart, claimsPart, signaturePart, ...extra] = token.split(".");
  if (!headerPart || !claimsPart || signaturePart === undefined || extra.length > 0) return null;

  const header = decode(headerPart);
  const claims = decode(claimsPart);
  if (!header || typeof claims?.sub !== "string" || typeof claims.exp !== "number") return null;

  if (header.alg === "none") {
    if (flaw !== "accepts-alg-none") return null;
  } else if (header.alg !== "HS256") {
    return null;
  } else if (flaw !== "skips-signature") {
    const expected = hmac(`${headerPart}.${claimsPart}`, secret);
    const actual = Buffer.from(signaturePart, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  }

  if (flaw !== "ignores-expiry" && claims.exp <= Date.now() / 1000) return null;

  return { sub: claims.sub, role: String(claims.role), exp: claims.exp };
}
