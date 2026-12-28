import { getDb } from "@/lib/db";
import { errorResponse } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

/** Returns a project with its endpoints. */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  const project = await getDb().project.findUnique({
    where: { id: (await params).id },
    select: { id: true, name: true, baseUrl: true, endpoints: { orderBy: { path: "asc" } } },
  });
  return project ? Response.json(project) : errorResponse(404, "Project not found.");
}

/** Deletes a project with its test users, scans and findings. */
export async function DELETE(_request: Request, { params }: Context): Promise<Response> {
  const { count } = await getDb().project.deleteMany({ where: { id: (await params).id } });
  return count ? Response.json({ deleted: true }) : errorResponse(404, "Project not found.");
}
