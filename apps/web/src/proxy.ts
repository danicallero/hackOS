import { DISCORD_APP_CALLBACK_URL, discordReturnOf } from "@hackos/shared/discord-link";
import { type NextRequest, NextResponse } from "next/server";
import { SHARE_NEXT_HEADER, SHARE_PATH_HEADER, SHARE_VIEW_HEADER } from "@/lib/share-headers";

/** Layouts cannot read the URL, and the link preview needs it (lib/share-card). */
export function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;
  // H43, #935: the mobile app started this link and finishes it under its own session.
  if (pathname === "/discord-role" && discordReturnOf(searchParams.get("state")) === "app") {
    const headers = { Location: `${DISCORD_APP_CALLBACK_URL}${search}` };
    return new Response(null, { status: 302, headers });
  }
  const headers = new Headers(request.headers);
  headers.set(SHARE_PATH_HEADER, request.nextUrl.pathname);
  headers.set(SHARE_NEXT_HEADER, request.nextUrl.searchParams.get("next") ?? "");
  headers.set(SHARE_VIEW_HEADER, request.nextUrl.searchParams.get("view") ?? "");
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/|og$|.*\\.).*)"] };
