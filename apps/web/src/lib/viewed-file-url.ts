import { API_URL } from "@/lib/env";
import { getViewedEdition } from "@/lib/viewed-edition";

/** For `<img>` and `<video>`, which cannot send the viewed edition as a header. */
export function viewedFileUrl(path: string, query: Record<string, string> = {}): string {
  const edition = getViewedEdition();
  const pairs = Object.entries({ ...(edition && { edition }), ...query }).map(
    ([name, value]) => `${name}=${encodeURIComponent(value)}`,
  );
  return `${API_URL}${path}${pairs.length > 0 ? `?${pairs.join("&")}` : ""}`;
}
