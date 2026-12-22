import type { MetadataRoute } from "next";
import { SOCIAL_IMAGE_PATH } from "@/lib/metadata";
import { INDEXABLE_PUBLIC_PATHS } from "@/lib/public-paths";

// The share image stays fetchable because some link previewers obey robots.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", SOCIAL_IMAGE_PATH, ...INDEXABLE_PUBLIC_PATHS.map((path) => `/${path}`)],
      disallow: "/",
    },
  };
}
