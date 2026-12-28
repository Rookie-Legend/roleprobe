import { getDb } from "@/lib/db";
import { errorResponse } from "@/lib/http";

/** Removes a test user and its tokens. Past findings are kept. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { count } = await getDb().identity.deleteMany({ where: { id: (await params).id } });
  return count ? Response.json({ deleted: true }) : errorResponse(404, "Test user not found.");
}
