import Link from "next/link";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const projects = await getDb().project.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, baseUrl: true, _count: { select: { endpoints: true } } },
  });

  return (
    <main>
      <h1>RoleProbe</h1>
      <p>Tests whether an API lets users see or do things they shouldn&apos;t.</p>
      <p className="notice" role="note">
        Only scan APIs you own or have permission to test.
      </p>
      <h2>Projects</h2>
      {projects.length === 0 ? (
        <p>No projects yet.</p>
      ) : (
        <ul>
          {projects.map((project) => (
            <li key={project.id}>
              <Link href={`/projects/${project.id}`}>{project.name}</Link>{" "}
              <span className="muted">
                {project.baseUrl}, {project._count.endpoints} endpoints
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link className="button" href="/projects/new">
        New project
      </Link>
    </main>
  );
}
