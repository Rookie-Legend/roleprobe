import { NextResponse, type NextRequest } from "next/server";

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Answers only when addressed as localhost. Without this, a hostile website could point
 * its own domain at 127.0.0.1 and read your findings through your browser (DNS rebinding).
 */
export function proxy(request: NextRequest): NextResponse {
  return LOCAL_HOST.test(request.headers.get("host") ?? "")
    ? NextResponse.next()
    : new NextResponse("RoleProbe only answers on localhost.", { status: 403 });
}
