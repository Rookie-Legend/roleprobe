import { checks } from "@/lib/checks";
import { getDb } from "@/lib/db";
import { parseEnv } from "@/lib/env";
import { createClient } from "@/lib/scanner/client";
import { runScan } from "@/lib/scanner/run";
import type { ApiResponse, CheckReport, ScanTarget } from "@/lib/scanner/types";
import { requireAllowed, SafetyError } from "@/lib/security/allowlist";
import { maskSecrets } from "@/lib/security/mask";
import { decryptToken, loadKey } from "@/lib/security/token-crypto";

const MAX_SCAN_MS = 10 * 60 * 1000;
const MAX_SAVED_BODY = 4_000;

/** Another scan is running. One at a time keeps the request rate limit meaningful. */
export class ScanBusyError extends Error {}

/** Records a new scan. Returns null if the project does not exist. */
export async function startScan(projectId: string, allowUnsafeMethods: boolean): Promise<string | null> {
  const db = getDb();
  const project = await db.project.findUnique({ where: { id: projectId }, select: { baseUrl: true } });
  if (!project) return null;
  requireAllowed(new URL(project.baseUrl), parseEnv(process.env).SCAN_ALLOWED_HOSTS);

  return db.$transaction(async (tx) => {
    // The lock stops two requests from both seeing "nothing is running".
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
    // A scan this old was cut off, for example by a restart. Don't let it block new ones.
    await tx.scan.updateMany({
      where: { status: "RUNNING", createdAt: { lt: new Date(Date.now() - 1.5 * MAX_SCAN_MS) } },
      data: { status: "FAILED", error: "The scan was interrupted.", finishedAt: new Date() },
    });
    if (await tx.scan.count({ where: { status: "RUNNING" } })) throw new ScanBusyError("Another scan is running.");
    const scan = await tx.scan.create({ data: { projectId, allowUnsafeMethods, status: "RUNNING" }, select: { id: true } });
    return scan.id;
  });
}

/** Loads a scan with all of its results, or null if it does not exist. */
export function getScan(id: string) {
  return getDb().scan.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, name: true, baseUrl: true } },
      checkResults: {
        include: { finding: true, endpoint: { select: { method: true, path: true } } },
        orderBy: [{ endpoint: { path: "asc" } }, { check: "asc" }],
      },
    },
  });
}

export type ScanDetails = NonNullable<Awaited<ReturnType<typeof getScan>>>;

/** Runs a recorded scan and saves each result as it arrives. Failures are saved, never thrown. */
export async function executeScan(scanId: string, minIntervalMs?: number): Promise<void> {
  const db = getDb();
  try {
    const env = parseEnv(process.env);
    const scan = await db.scan.findUniqueOrThrow({
      where: { id: scanId },
      include: { project: { include: { endpoints: { orderBy: { path: "asc" } }, identities: { include: { ownedResources: true }, orderBy: { name: "asc" } } } } },
    });
    const key = loadKey(env.TOKEN_KEY_FILE);
    const target: ScanTarget = {
      baseUrl: scan.project.baseUrl,
      endpoints: scan.project.endpoints,
      identities: scan.project.identities.map((identity) => ({
        id: identity.id,
        name: identity.name,
        role: identity.role,
        token: decryptToken(identity.encryptedToken, key),
        expiredToken: identity.encryptedExpiredToken && decryptToken(identity.encryptedExpiredToken, key),
        resources: identity.ownedResources.map(({ resourceType, resourceId }) => ({ type: resourceType, id: resourceId })),
      })),
    };
    const secrets = target.identities.flatMap(({ token, expiredToken }) => (expiredToken ? [token, expiredToken] : [token]));

    const send = createClient({ allowlist: env.SCAN_ALLOWED_HOSTS, minIntervalMs, signal: AbortSignal.timeout(MAX_SCAN_MS) });
    for await (const report of runScan(target, { checks, send, allowUnsafeMethods: scan.allowUnsafeMethods })) {
      await saveReport(scanId, report, secrets);
    }
    await db.scan.update({ where: { id: scanId }, data: { status: "COMPLETED", finishedAt: new Date() } });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    const message =
      error instanceof SafetyError ? error.message : timedOut ? "The scan took too long and was stopped." : "The scan failed unexpectedly.";
    // Only the error's type is logged. Its message could contain request details.
    if (!(error instanceof SafetyError)) console.error("Scan failed:", error instanceof Error ? error.name : "unknown error");
    await db.scan.updateMany({ where: { id: scanId }, data: { status: "FAILED", error: message, finishedAt: new Date() } });
  }
}

async function saveReport(scanId: string, report: CheckReport, secrets: string[]): Promise<void> {
  // Mask before shortening, or a token cut in half would no longer be recognised.
  const clean = ({ status, body }: ApiResponse) => ({
    status,
    body: maskSecrets(body, secrets).replaceAll("\0", "").slice(0, MAX_SAVED_BODY),
  });
  const { check, endpointId, identityId, outcome, reason } = report;

  await getDb().checkResult.create({
    data: {
      scanId,
      check,
      endpointId,
      identityId,
      outcome,
      reason,
      ...(report.outcome === "FLAGGED" && {
        finding: {
          create: {
            severity: report.finding.severity,
            confidence: report.finding.confidence,
            title: report.finding.title,
            remediation: report.finding.remediation,
            request: { ...report.finding.request, url: maskSecrets(report.finding.request.url, secrets) },
            response: { ...clean(report.finding.response), baseline: clean(report.finding.baseline) },
          },
        },
      }),
    },
  });
}
