import { errorResponse } from "@/lib/http";
import { getScan } from "@/lib/scans";

/** Returns a scan with all of its results. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const scan = await getScan((await params).id);
  return scan ? Response.json(scan) : errorResponse(404, "Scan not found.");
}
