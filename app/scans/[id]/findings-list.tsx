"use client";

import { useState } from "react";
import { filterBySeverity, prettyBody, SEVERITIES, type FindingView, type Severity } from "@/lib/findings";

export function FindingsList({ findings, running }: { findings: FindingView[]; running: boolean }) {
  const [severity, setSeverity] = useState<Severity | "ALL">("ALL");
  if (findings.length === 0) return <p>{running ? "None so far." : "No findings."}</p>;

  const shown = filterBySeverity(findings, severity);
  return (
    <>
      <label className="filter">
        Severity
        <select value={severity} onChange={(event) => setSeverity(event.target.value as Severity | "ALL")}>
          <option value="ALL">All ({findings.length})</option>
          {SEVERITIES.map((level) => (
            <option key={level} value={level}>
              {level.toLowerCase()} ({filterBySeverity(findings, level).length})
            </option>
          ))}
        </select>
      </label>
      {shown.length === 0 && <p>No findings with this severity.</p>}
      {shown.map((finding) => (
        <article key={finding.id} className="finding">
          <h3>{finding.title}</h3>
          <p>
            <span className={`badge ${finding.severity.toLowerCase()}`}>{finding.severity.toLowerCase()}</span> {finding.check},{" "}
            {finding.confidence.toLowerCase()} confidence
          </p>
          <p>
            <strong>Why it was flagged:</strong> {finding.reason}
          </p>
          <p>
            <strong>How to fix it:</strong> {finding.remediation}
          </p>
          <details>
            <summary>Request and responses</summary>
            <h4>Request</h4>
            <pre>
              {finding.request.method} {finding.request.url}
              {"\n"}Authorization: {finding.request.authorization}
            </pre>
            <h4>Response (status {finding.response.status})</h4>
            <pre>{prettyBody(finding.response.body)}</pre>
            <h4>What the allowed user got (status {finding.baseline.status})</h4>
            <pre>{prettyBody(finding.baseline.body)}</pre>
          </details>
        </article>
      ))}
    </>
  );
}
