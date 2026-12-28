import { after } from "next/server";
import { z } from "zod";
import { errorResponse, readJson } from "@/lib/http";
import { executeScan, ScanBusyError, startScan } from "@/lib/scans";
import { SafetyError } from "@/lib/security/allowlist";

const scanSchema = z.strictObject({ allowUnsafeMethods: z.boolean().default(false) });

/** Starts a scan and answers straight away. The scan carries on in the background. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const input = await readJson(request, scanSchema);
  if (input instanceof Response) return input;

  const { id: projectId } = await params;
  try {
    const scanId = await startScan(projectId, input.allowUnsafeMethods);
    if (!scanId) return errorResponse(404, "Project not found.");
    after(() => executeScan(scanId));
    return Response.json({ id: scanId }, { status: 202 });
  } catch (error) {
    if (error instanceof SafetyError) return errorResponse(400, error.message);
    if (error instanceof ScanBusyError) return errorResponse(409, error.message);
    throw error;
  }
}
