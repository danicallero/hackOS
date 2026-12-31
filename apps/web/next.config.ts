import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { INDEXABLE_PUBLIC_PATHS } from "./src/lib/public-paths";
import { PUBLISHED_URL_REDIRECTS } from "./src/lib/redirects";

const dirname = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Self-contained server bundle for a lean production Docker image
  // (apps/web/Dockerfile). The web app is its own deployable service behind
  // Caddy; it is never served by the API.
  output: "standalone",
  // @hackos/shared ships raw TypeScript (exports point at src/*.ts); let Next
  // compile it as part of the app build.
  transpilePackages: ["@hackos/shared"],
  // Link previewers read only <head>; streamed metadata would arrive after it.
  htmlLimitedBots: /.*/,
  // CI builds the app once per browser shard, after its `typecheck` job has checked the same types.
  // Every other build, the images included, keeps the check.
  typescript: { ignoreBuildErrors: process.env.SKIP_BUILD_TYPECHECK === "1" },
  // Long agent and test sessions grew this cache to 39 GB and filled the disk.
  experimental: { turbopackFileSystemCacheForDev: process.env.WEB_DEV_DISK_CACHE !== "off" },
  // The share card (app/og) reads the edition palette at runtime.
  outputFileTracingIncludes: { "/og": ["./src/styles/theme.css"] },
  async rewrites() {
    // #935 Android App Links: generated from deployment env, see the route.
    return [{ source: "/.well-known/assetlinks.json", destination: "/android-assetlinks.json" }];
  },
  async redirects() {
    // The public schedule used to live at its own route; it is now /timetable for everyone.
    return [
      { source: "/horario", destination: "/timetable", permanent: true },
      ...PUBLISHED_URL_REDIRECTS,
      // H51: notification settings moved from an inbox tab to the page behind its gear.
      {
        source: "/inbox",
        has: [{ type: "query", key: "tab", value: "preferences" }],
        destination: "/inbox/preferences",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      // Nothing is indexed except the public pages listed in lib/public-paths.ts; icons, logos
      // and generated images included.
      {
        source: `/:path((?!${INDEXABLE_PUBLIC_PATHS.map((path) => path.replaceAll(".", "\\.")).join("|")}).+)`,
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet, noimageindex" },
        ],
      },
      // #1083: certificate pages also never leak the code through Referer.
      {
        source: "/verify/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/applications/:action(confirm|decline)",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        source: "/verify-email",
        headers: [
          { key: "Referrer-Policy", value: "strict-origin" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
    ];
  },
  // The monorepo root is two levels up; needed so `standalone` traces
  // workspace deps (@hackos/shared) correctly.
  outputFileTracingRoot: path.join(dirname, "../../"),
};

export default nextConfig;
