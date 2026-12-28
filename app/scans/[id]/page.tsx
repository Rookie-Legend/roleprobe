import Link from "next/link";
import { notFound } from "next/navigation";
import { CHECK_NAMES, toFindings } from "@/lib/findings";
import { formatTime } from "@/lib/format";
import { getScan } from "@/lib/scans";
import { FindingsList } from "./findings-list";
import { RefreshWhileRunning } from "./refresh-while-running";

export const dynamic = "force-dynamic";

const OUTCOMES = { FLAGGED: "Findings", PASSED: "Passed", INCONCLUSIVE: "Inconclusive", SKIPPED: "Skipped" } as const;

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const scan = await getScan((await params).id);
  if (!scan) notFound();
  const running = scan.status === "RUNNING";
  const others = scan.checkResults.filter((result) => result.outcome !== "FLAGGED");

  return (
    <main>
      <Link href={`/projects/${scan.project.id}`}>{scan.project.name}</Link>
      <h1>Scan results</h1>
      <p className="muted">
        {scan.project.baseUrl}, {formatTime(scan.createdAt)}, {scan.allowUnsafeMethods ? "all methods" : "GET only"}
      </p>
      {running && <RefreshWhileRunning />}
      <p role="status">{running ? "Scanning..." : scan.status === "FAILED" ? `Failed: ${scan.error}` : "Completed"}</p>

      <dl className="counts">
        {Object.entries(OUTCOMES).map(([outcome, label]) => (
          <div key={outcome}>
            <dt>{label}</dt>
            <dd>{scan.checkResults.filter((result) => result.outcome === outcome).length}</dd>
          </div>
        ))}
      </dl>
      {!running && (
        <a className="button" href={`/api/scans/${scan.id}/report`} download>
          Download report
        </a>
      )}

      <h2>Findings</h2>
      <FindingsList findings={toFindings(scan.checkResults)} running={running} />

      <h2>Other checks</h2>
      <details>
        <summary>Show {others.length} checks that found no problem or could not decide</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Endpoint</th>
                <th scope="col">Check</th>
                <th scope="col">Outcome</th>
                <th scope="col">Reason</th>
              </tr>
            </thead>
            <tbody>
              {others.map((result) => (
                <tr key={result.id}>
                  <td>
                    <code>
                      {result.endpoint.method} {result.endpoint.path}
                    </code>
                  </td>
                  <td>{CHECK_NAMES[result.check]}</td>
                  <td>{OUTCOMES[result.outcome]}</td>
                  <td>{result.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </main>
  );
}
