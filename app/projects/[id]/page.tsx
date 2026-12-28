import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { parseOpenApi } from "@/lib/openapi/parse";
import { EndpointRow } from "./endpoint-row";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getDb().project.findUnique({
    where: { id },
    include: { endpoints: { orderBy: [{ path: "asc" }, { method: "asc" }] } },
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
    </main>
  );
}
