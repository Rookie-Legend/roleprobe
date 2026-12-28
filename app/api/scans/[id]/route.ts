import { getDb } from "@/lib/db";
import { errorResponse } from "@/lib/http";

/** Returns a scan with all of its results. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const scan = await getDb().scan.findUnique({
    where: { id },
    include: {
      checkResults: {
        include: { finding: true, endpoint: { select: { method: true, path: true } }, identity: { select: { name: true } } },
      },
    },
  });
  return scan ? Response.json(scan) : errorResponse(404, "Scan not found.");
}
