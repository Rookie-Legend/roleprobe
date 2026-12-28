import type { ApiResponse, Confidence } from "./types";

export type Comparison =
  | { result: "match"; confidence: Confidence; reason: string }
  | { result: "refused"; reason: string }
  | { result: "unclear"; reason: string };

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Some APIs send errors with status 200. Recognises the common ways of doing it. */
function looksLikeError(body: string): boolean {
  const json = parseJson(body);
  if (typeof json !== "object" || json === null || Array.isArray(json)) return false;
  const { error, errors, success, ok } = json as Record<string, unknown>;
  const hasErrors = Array.isArray(errors) ? errors.length > 0 : Boolean(errors);
  return Boolean(error) || hasErrors || success === false || ok === false;
}

/** Lists every value with its location: {"a":{"b":1}} gives "a.b" -> 1. */
function leaves(value: unknown, path = "", found = new Map<string, unknown>()): Map<string, unknown> {
  if (typeof value === "object" && value !== null) {
    for (const [key, child] of Object.entries(value)) leaves(child, `${path}.${key}`, found);
  } else {
    found.set(path, value);
  }
  return found;
}

/** Whether a JSON body holds this exact value anywhere, as text or as a number. */
export function containsValue({ body }: ApiResponse, value: string): boolean {
  return [...leaves(parseJson(body)).values()].some((leaf) => String(leaf) === value);
}

/** Why a baseline cannot be used, or null if it is good. */
export function baselineProblem({ status, body }: ApiResponse): string | null {
  if (status < 200 || status > 299) return `The allowed user's own request failed with status ${status}.`;
  if (looksLikeError(body)) return "The allowed user's own request returned an error message.";
  return null;
}

/**
 * Decides whether an attempt got what the allowed user got.
 * A success status alone is never enough: the body has to match too.
 */
export function compareToBaseline(baseline: ApiResponse, attempt: ApiResponse): Comparison {
  const { status } = attempt;
  if (status === 429 || status >= 500) {
    return { result: "unclear", reason: `The API answered with status ${status}, which does not show whether access is allowed.` };
  }
  if (status < 200 || status > 299) return { result: "refused", reason: `Refused with status ${status}.` };
  if (looksLikeError(attempt.body)) {
    return { result: "refused", reason: `Refused with an error message in the body, despite status ${status}.` };
  }

  const expected = parseJson(baseline.body);
  const actual = parseJson(attempt.body);
  if (expected === undefined || actual === undefined) {
    return baseline.body.trim() !== "" && baseline.body === attempt.body
      ? { result: "match", confidence: "HIGH", reason: "The response is identical to the allowed user's." }
      : { result: "unclear", reason: "The request succeeded, but the bodies could not be compared. Check it by hand." };
  }

  const expectedLeaves = leaves(expected);
  const actualLeaves = leaves(actual);
  if (expectedLeaves.size === 0) {
    return { result: "unclear", reason: "The allowed user's response holds no data to compare." };
  }
  // Dividing by the larger side means extra or missing fields both lower the score.
  const same = [...expectedLeaves].filter(([path, value]) => actualLeaves.has(path) && actualLeaves.get(path) === value).length;
  const total = Math.max(expectedLeaves.size, actualLeaves.size);

  if (same === total) {
    return { result: "match", confidence: "HIGH", reason: "The response is identical to the allowed user's." };
  }
  const reason = `${same} of ${total} values match the allowed user's response.`;
  if (same / total >= 0.8) return { result: "match", confidence: "HIGH", reason };
  if (same / total >= 0.5) return { result: "match", confidence: "MEDIUM", reason };
  return { result: "unclear", reason: `The request succeeded, but only ${reason} Check it by hand.` };
}
