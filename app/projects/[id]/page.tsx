import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteButton } from "@/app/delete-button";
import { getDb } from "@/lib/db";
import { formatTime } from "@/lib/format";
import { parseOpenApi } from "@/lib/openapi/parse";
import { EndpointRow } from "./endpoint-row";
import { IdentityForm } from "./identity-form";
import { StartScan } from "./start-scan";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getDb().project.findUnique({
    where: { id },
    include: {
      endpoints: { orderBy: [{ path: "asc" }, { method: "asc" }] },
      // Tokens are left out on purpose: the page has no use for them.
      identities: { orderBy: { name: "asc" }, select: { id: true, name: true, role: true, ownedResources: true } },
      scans: {
        orderBy: { createdAt: "desc" },
        take: 20,
        include: { _count: { select: { checkResults: { where: { outcome: "FLAGGED" } } } } },
      },
    },
  });
  if (!project) notFound();

  // The file's own login rules, shown as hints beside each endpoint.
  const loginHints = new Map(
    parseOpenApi(JSON.stringify(project.openApiSpec)).endpoints.map((endpoint) => [
      `${endpoint.method} ${endpoint.path}`,
      endpoint.requiresLogin,
    ]),
  );
  const toReview = project.endpoints.filter((endpoint) => endpoint.policy === null).length;
  const recordTypes = [...new Set(project.endpoints.flatMap((endpoint) => endpoint.resourceType ?? []))];

  return (
    <main>
      <Link href="/">All projects</Link>
      <h1>{project.name}</h1>
      <p className="muted">{project.baseUrl}</p>

      <h2>Endpoints</h2>
      <p>
        Set who should be allowed to call each endpoint.{" "}
        {toReview === 0 ? "All reviewed." : `${toReview} of ${project.endpoints.length} still to review.`}
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Endpoint</th>
              <th scope="col">File says</th>
              <th scope="col">Who should be allowed</th>
            </tr>
          </thead>
          <tbody>
            {project.endpoints.map((endpoint) => (
              <EndpointRow
                key={endpoint.id}
                endpoint={endpoint}
                requiresLogin={loginHints.get(`${endpoint.method} ${endpoint.path}`) ?? null}
              />
            ))}
          </tbody>
        </table>
      </div>

      <h2>Test users</h2>
      <p>Add at least two users with the same role, and one for each other role. Tokens are encrypted and never shown again.</p>
      {project.identities.length > 0 && (
        <ul className="rows">
          {project.identities.map((identity) => (
            <li key={identity.id}>
              <span>
                <strong>{identity.name}</strong> ({identity.role})
                <span className="muted">
                  {" "}
                  owns {identity.ownedResources.map(({ resourceType, resourceId }) => `${resourceType} ${resourceId}`).join(", ") || "no records"}
                </span>
              </span>
              <DeleteButton url={`/api/identities/${identity.id}`} label="Remove" question={`Remove ${identity.name} and their tokens?`} />
            </li>
          ))}
        </ul>
      )}
      <details open={project.identities.length === 0}>
        <summary>Add a test user</summary>
        <IdentityForm projectId={project.id} recordTypes={recordTypes} />
      </details>

      <h2>Scans</h2>
      <p className="notice" role="note">
        Only scan APIs you own or have permission to test.
      </p>
      <StartScan projectId={project.id} ready={project.identities.length > 0 && toReview < project.endpoints.length} />
      {project.scans.length > 0 && (
        <ul className="rows">
          {project.scans.map((scan) => (
            <li key={scan.id}>
              <Link href={`/scans/${scan.id}`}>{formatTime(scan.createdAt)}</Link>
              <span className="muted">
                {scan.status.toLowerCase()}, {scan._count.checkResults} {scan._count.checkResults === 1 ? "finding" : "findings"}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2>Delete project</h2>
      <DeleteButton
        url={`/api/projects/${project.id}`}
        label="Delete project"
        question={`Delete ${project.name} with its test users, scans and findings? This cannot be undone.`}
        nextPage="/"
      />
    </main>
  );
}
