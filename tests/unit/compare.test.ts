import { describe, expect, it } from "vitest";
import { baselineProblem, compareToBaseline } from "@/lib/scanner/compare";

const json = (body: unknown, status = 200) => ({ status, body: JSON.stringify(body) });
const payslip = { id: "101", employeeId: "2", month: "2026-11", netPay: 4100, generatedAt: "10:00" };

describe("compareToBaseline", () => {
  const baseline = json(payslip);

  it("matches identical data, and data where only a timestamp changed", () => {
    expect(compareToBaseline(baseline, baseline)).toMatchObject({ result: "match", confidence: "HIGH" });
    expect(compareToBaseline(baseline, json({ ...payslip, generatedAt: "10:01" }))).toMatchObject({ result: "match", confidence: "HIGH" });
  });

  it("is less confident when more values differ", () => {
    const attempt = json({ ...payslip, generatedAt: "10:01", netPay: 1 });
    expect(compareToBaseline(baseline, attempt)).toMatchObject({ result: "match", confidence: "MEDIUM" });
  });

  it.each([
    ["a 401", json({}, 401)],
    ["a redirect to a login page", { status: 302, body: "" }],
    ["an error sent with status 200", json({ error: "Not available" })],
    ["success: false with status 200", json({ success: false, data: null })],
    ["a list of errors with status 200", json({ data: null, errors: [{ message: "Forbidden" }] })],
  ])("treats %s as refused", (_name, attempt) => {
    expect(compareToBaseline(baseline, attempt).result).toBe("refused");
  });

  it.each([
    ["different data", baseline, json({ id: "102", message: "hello" })],
    ["a server error", baseline, json({}, 500)],
    ["rate limiting", baseline, json({}, 429)],
    ["an HTML page instead of JSON", baseline, { status: 200, body: "<h1>Log in</h1>" }],
    ["two empty lists", json({ items: [] }), json({ items: [] })],
    ["two empty bodies", { status: 200, body: "" }, { status: 200, body: "" }],
  ])("does not guess about %s", (_name, expected, attempt) => {
    expect(compareToBaseline(expected, attempt).result).toBe("unclear");
  });

  it("does not mistake an empty errors list for a refusal", () => {
    const body = json({ ...payslip, errors: [] });
    expect(compareToBaseline(body, body).result).toBe("match");
  });
});

it("rejects a baseline that failed or holds an error message", () => {
  expect(baselineProblem(json(payslip))).toBeNull();
  expect(baselineProblem(json({}, 404))).toContain("404");
  expect(baselineProblem(json({ error: "Token expired" }))).toContain("error message");
});
