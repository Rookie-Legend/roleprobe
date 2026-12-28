import { getDb } from "@/lib/db";
import { errorResponse, readJson } from "@/lib/http";
import { policyColumns, policyFitsPath, policySchema } from "@/lib/policy";

/** Records who should be allowed to call this endpoint. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const input = await readJson(request, policySchema);
  if (input instanceof Response) return input;

  const { id } = await params;
  const endpoint = await getDb().endpoint.findUnique({ where: { id }, select: { path: true } });
  if (!endpoint) return errorResponse(404, "Endpoint not found.");
  if (!policyFitsPath(input, endpoint.path)) {
    return errorResponse(400, "Owner only needs an ID in the path.");
  }

  const saved = await getDb().endpoint.update({
    where: { id },
    data: policyColumns(input),
    select: { policy: true, allowedRoles: true, resourceType: true },
  });
  return Response.json(saved);
}
