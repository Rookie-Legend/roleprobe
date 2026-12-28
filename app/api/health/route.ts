import { getDb } from "@/lib/db";

// Always check the live database rather than a result cached at build time.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", database: "up" });
  } catch {
    // The error could contain connection details, so it is not returned.
    return Response.json({ status: "error", database: "down" }, { status: 503 });
  }
}
