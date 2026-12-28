import { getDb } from "@/lib/db";
import { errorResponse, readJson } from "@/lib/http";
import { createIdentity, identitySchema } from "@/lib/identities";

/** Adds a test user to a project. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const input = await readJson(request, identitySchema);
  if (input instanceof Response) return input;

  const { id: projectId } = await params;
  if (!(await getDb().project.count({ where: { id: projectId } }))) return errorResponse(404, "Project not found.");
  if (await getDb().identity.count({ where: { projectId, name: input.name } })) {
    return errorResponse(409, "This project already has a test user with that name.");
  }
  return Response.json({ id: await createIdentity(projectId, input) }, { status: 201 });
}
