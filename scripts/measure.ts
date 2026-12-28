// Scans the demo API in both modes and compares the findings with demo-api/BUGS.md.
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { call, compose, createDemoProject } from "./demo-project.ts";

const CHECKS: Record<string, string> = {
  "Missing token": "MISSING_TOKEN",
  "Tampered token": "TAMPERED_TOKEN",
  "alg none": "ALG_NONE",
  "Expired token": "EXPIRED_TOKEN",
  "BOLA / IDOR": "BOLA",
  BFLA: "BFLA",
};

interface Scan {
  status: string;
  error: string | null;
  createdAt: string;
  finishedAt: string;
  checkResults: { check: string; outcome: string; endpoint: { method: string; path: string } }[];
}

/** Reads the planted bugs from the answer key: "CHECK METHOD /path" -> bug ID. */
const planted = new Map(
  [...readFileSync(new URL("../demo-api/BUGS.md", import.meta.url), "utf8").matchAll(/^\| (BUG-\d+) \| (.+?) \| `(.+?)` \|/gm)].map(
    ([, bug, check, endpoint]) => [`${CHECKS[check ?? ""]} ${endpoint}`, bug ?? ""],
  ),
);

async function scan(projectId: string, allowUnsafeMethods: boolean): Promise<Scan> {
  const { id } = await call<{ id: string }>("POST", `/api/projects/${projectId}/scans`, { allowUnsafeMethods });
  for (;;) {
    const result = await call<Scan>("GET", `/api/scans/${id}`);
    if (result.status === "COMPLETED") return result;
    if (result.status === "FAILED") throw new Error(`Scan failed: ${result.error}`);
    await sleep(250);
  }
}

const projectId = await createDemoProject("Measurement (temporary)");
try {
  console.log("| Demo mode | Methods | Planted bugs found | Missed | False alarms | Inconclusive | Time |");
  console.log("|---|---|---|---|---|---|---|");
  for (const mode of ["vulnerable", "fixed"]) {
    compose(["up", "-d", "--wait", "demo-api"], { DEMO_MODE: mode });
    for (const allowUnsafeMethods of [false, true]) {
      const result = await scan(projectId, allowUnsafeMethods);
      const flagged = result.checkResults
        .filter(({ outcome }) => outcome === "FLAGGED")
        .map(({ check, endpoint }) => `${check} ${endpoint.method} ${endpoint.path}`);
      const bugs = mode === "vulnerable" ? planted : new Map<string, string>();
      const missed = [...bugs].filter(([key]) => !flagged.includes(key)).map(([, bug]) => bug);
      const falseAlarms = flagged.filter((key) => !bugs.has(key));
      const unclear = result.checkResults.filter(({ outcome }) => outcome === "INCONCLUSIVE").length;
      const seconds = (Date.parse(result.finishedAt) - Date.parse(result.createdAt)) / 1000;
      const found = mode === "vulnerable" ? `${bugs.size - missed.length} of ${bugs.size}` : "none planted";
      console.log(
        `| ${mode} | ${allowUnsafeMethods ? "all" : "GET only"} | ${found} | ${missed.join(", ") || "none"} | ${falseAlarms.join(", ") || 0} | ${unclear} | ${seconds.toFixed(1)} s |`,
      );
    }
  }
} finally {
  await call("DELETE", `/api/projects/${projectId}`);
  compose(["up", "-d", "--wait", "demo-api"]);
}
