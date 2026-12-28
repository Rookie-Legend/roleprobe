// The scanner's own types. It knows nothing about Next.js or the database.
import type { HttpMethod } from "@/lib/openapi/parse";

export interface ScanEndpoint {
  id: string;
  method: HttpMethod;
  path: string;
  /** Null until the user has reviewed the endpoint. */
  policy: "PUBLIC" | "AUTHENTICATED" | "OWNER" | "ROLES" | null;
  allowedRoles: string[];
  resourceType: string | null;
}

export interface ScanIdentity {
  id: string;
  name: string;
  role: string;
  token: string;
  expiredToken: string | null;
  resources: { type: string; id: string }[];
}

export interface ScanTarget {
  baseUrl: string;
  endpoints: ScanEndpoint[];
  identities: ScanIdentity[];
}

export interface ApiRequest {
  method: HttpMethod;
  url: string;
  /** Null sends no Authorization header at all. */
  token: string | null;
}

export interface ApiResponse {
  status: number;
  body: string;
}

/** Sends one request. Throws RequestError if no usable response came back. */
export type Send = (request: ApiRequest) => Promise<ApiResponse>;

export type CheckType = "MISSING_TOKEN" | "TAMPERED_TOKEN" | "ALG_NONE" | "EXPIRED_TOKEN" | "BOLA" | "BFLA";
export type Confidence = "LOW" | "MEDIUM" | "HIGH";

export interface FindingDetails {
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  confidence: Confidence;
  title: string;
  remediation: string;
  request: { method: string; url: string; authorization: string };
  response: ApiResponse;
  baseline: ApiResponse;
}

export type CheckReport = {
  check: CheckType;
  endpointId: string;
  /** The identity that made the request, or null if none did. */
  identityId: string | null;
  /** One line explaining the outcome. */
  reason: string;
} & ({ outcome: "PASSED" | "INCONCLUSIVE" | "SKIPPED" } | { outcome: "FLAGGED"; finding: FindingDetails });

export interface CheckContext {
  endpoint: ScanEndpoint;
  identities: ScanIdentity[];
  baseUrl: string;
  send: Send;
}

export interface Check {
  type: CheckType;
  /** Tests one endpoint and gives one overall result for it. */
  run: (context: CheckContext) => Promise<CheckReport>;
}
