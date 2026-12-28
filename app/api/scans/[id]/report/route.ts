import { errorResponse } from "@/lib/http";
import { buildReport } from "@/lib/report";
import { getScan } from "@/lib/scans";

/** Downloads a scan's report as a Markdown file. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const scan = await getScan((await params).id);
  if (!scan) return errorResponse(404, "Scan not found.");
  if (scan.status === "RUNNING") return errorResponse(409, "The scan is still running.");
  return new Response(buildReport(scan), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="roleprobe-${scan.createdAt.toISOString().slice(0, 10)}.md"`,
    },
  });
}
