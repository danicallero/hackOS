import { type NextRequest, NextResponse } from "next/server";
import { SHARE_NEXT_HEADER, SHARE_PATH_HEADER, SHARE_VIEW_HEADER } from "@/lib/share-headers";

/** Layouts cannot read the URL, and the link preview needs it (lib/share-card). */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(SHARE_PATH_HEADER, request.nextUrl.pathname);
  headers.set(SHARE_NEXT_HEADER, request.nextUrl.searchParams.get("next") ?? "");
  headers.set(SHARE_VIEW_HEADER, request.nextUrl.searchParams.get("view") ?? "");
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/|og$|.*\\.).*)"] };
