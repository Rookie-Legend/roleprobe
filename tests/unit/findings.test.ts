import { describe, expect, it } from "vitest";
import { filterBySeverity, prettyBody, toFindings } from "@/lib/findings";
import { buildReport } from "@/lib/report";
import { parseResources } from "@/lib/resources";
import type { ScanDetails } from "@/lib/scans";

const result = (severity: string, title: string, body = '{"id":1}') => ({
  check: "BOLA",
  outcome: "FLAGGED",
  reason: "Bob read a record.",
  endpoint: { method: "GET", path: "/payslips/{id}" },
  finding: {
    id: title,
    severity,
    confidence: "HIGH",
    title,
    remediation: "Check the owner.",
    request: { method: "GET", url: "http://api.test/payslips/1", authorization: "Bob's token" },
    response: { status: 200, body, baseline: { status: 200, body: "{}" } },
  },
});

const scan = (checkResults: unknown[]) =>
  ({
    status: "COMPLETED",
    error: null,
    allowUnsafeMethods: false,
    createdAt: new Date("2026-12-28T05:00:00Z"),
    project: { id: "p", name: "Demo", baseUrl: "http://api.test" },
    checkResults,
  }) as unknown as ScanDetails;

describe("findings", () => {
  const findings = toFindings(
    scan([result("LOW", "a"), result("CRITICAL", "c"), result("HIGH", "b"), { ...result("LOW", "x"), finding: null }]).checkResults,
  );

  it("are sorted with the most severe first", () => {
    expect(findings.map((finding) => finding.severity)).toEqual(["CRITICAL", "HIGH", "LOW"]);
  });

  it("can be filtered by severity", () => {
    expect(filterBySeverity(findings, "HIGH").map((finding) => finding.title)).toEqual(["b"]);
    expect(filterBySeverity(findings, "MEDIUM")).toEqual([]);
    expect(filterBySeverity(findings, "ALL")).toHaveLength(3);
  });

  it("show JSON indented and other text unchanged", () => {
    expect(prettyBody('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(prettyBody("<h1>")).toBe("<h1>");
  });
});

describe("report", () => {
  it("lists findings, counts and inconclusive checks", () => {
    const unclear = { ...result("LOW", "x"), outcome: "INCONCLUSIVE", reason: "Status 500", finding: null };
    const report = buildReport(scan([result("HIGH", "Payslips are exposed"), unclear]));
    expect(report).toContain("### 1. Payslips are exposed");
    expect(report).toContain("| 1 | 0 | 1 | 0 |");
    expect(report).toContain("Authorization: Bob's token");
    expect(report).toContain("(BOLA / IDOR): Status 500");
  });

  it("does not let the scanned API add its own headings, HTML or code fences", () => {
    const report = buildReport(scan([result("HIGH", "<img src=x>\n# Fake heading", "```\n# Escaped the block")]));
    expect(report).not.toMatch(/^# Fake/m);
    expect(report).not.toMatch(/[^\\]<img/);
    expect(report).toContain("````\n```\n# Escaped the block\n````");
  });
});

describe("parseResources", () => {
  it("reads one record type per line", () => {
    expect(parseResources("payslip: 101, 102\n\nemployee:2\n")).toEqual([
      { type: "payslip", id: "101" },
      { type: "payslip", id: "102" },
      { type: "employee", id: "2" },
    ]);
    expect(parseResources("")).toEqual([]);
    expect(parseResources("urn: a:b")).toEqual([{ type: "urn", id: "a:b" }]);
  });

  it.each(["payslip", "payslip:", ": 101"])("refuses %s", (text) => {
    expect(() => parseResources(text)).toThrow("type: id, id");
  });
});
