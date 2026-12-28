import { CHECK_NAMES, prettyBody, toFindings } from "@/lib/findings";
import { formatTime } from "@/lib/format";
import type { ScanDetails } from "@/lib/scans";

/** Stops text from the scanned API or the user being read as Markdown or HTML. */
const plain = (text: string) => text.replace(/\s+/g, " ").replace(/[\\`*_{}[\]<>|#~!&]/g, "\\$&");

/** Uses a fence longer than any run of backticks inside, so the text cannot close it early. */
function codeBlock(text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(longest + 1);
  return `${fence}\n${text}\n${fence}`;
}

/** Builds the report. Saved findings are already masked, so it holds no tokens. */
export function buildReport(scan: ScanDetails): string {
  const findings = toFindings(scan.checkResults);
  const count = (outcome: string) => scan.checkResults.filter((result) => result.outcome === outcome).length;
  const unclear = scan.checkResults.filter((result) => result.outcome === "INCONCLUSIVE");

  const parts = [
    `# Access control report: ${plain(scan.project.name)}`,
    [
      `- API: ${plain(scan.project.baseUrl)}`,
      `- Scanned: ${formatTime(scan.createdAt)}`,
      `- Status: ${scan.status.toLowerCase()}${scan.error ? `. ${plain(scan.error)}` : ""}`,
      `- Methods sent: ${scan.allowUnsafeMethods ? "all" : "GET only"}`,
    ].join("\n"),
    "## Summary",
    `| Findings | Passed | Inconclusive | Skipped |\n|---|---|---|---|\n| ${findings.length} | ${count("PASSED")} | ${count("INCONCLUSIVE")} | ${count("SKIPPED")} |`,
    "## Findings",
    ...(findings.length === 0 ? ["No findings."] : []),
    ...findings.map((finding, index) =>
      [
        `### ${index + 1}. ${plain(finding.title)}`,
        `**${finding.severity}** severity, ${finding.confidence.toLowerCase()} confidence. Check: ${plain(finding.check)}.`,
        `**Why it was flagged:** ${plain(finding.reason)}`,
        `**How to fix it:** ${plain(finding.remediation)}`,
        "**Request**",
        codeBlock(`${finding.request.method} ${finding.request.url}\nAuthorization: ${finding.request.authorization}`),
        `**Response** (status ${finding.response.status})`,
        codeBlock(prettyBody(finding.response.body)),
      ].join("\n\n"),
    ),
  ];
  if (unclear.length > 0) {
    parts.push(
      "## Inconclusive checks",
      "These need a person to look at them. They are not passes.",
      unclear.map(({ check, endpoint, reason }) => `- ${endpoint.method} ${plain(endpoint.path)} (${CHECK_NAMES[check]}): ${plain(reason)}`).join("\n"),
    );
  }
  return `${parts.join("\n\n")}\n`;
}
