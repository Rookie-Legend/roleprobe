import { errorResponse, readJson } from "@/lib/http";
import { OpenApiError } from "@/lib/openapi/parse";
import { createProject, projectSchema } from "@/lib/projects";

export async function POST(request: Request): Promise<Response> {
  const input = await readJson(request, projectSchema);
  if (input instanceof Response) return input;
  try {
    return Response.json({ id: await createProject(input) }, { status: 201 });
  } catch (error) {
    if (error instanceof OpenApiError) return errorResponse(400, error.message);
    throw error;
  }
}
