// #935: served at /.well-known/assetlinks.json through a rewrite in next.config.ts.
import { assetLinks } from "@/lib/app-links";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(assetLinks(process.env.ANDROID_APP_CERT_SHA256), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
