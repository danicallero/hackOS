import { API_URL } from "@/lib/env";

/** A module function, not a prop: server pages cannot pass functions to client components. */
export function projectAssetUrl(path: string) {
  return new URL(path, API_URL).toString();
}

export function projectCoverUrl(
  files: readonly { mimeType: string; thumbnailUrl: string | null; url: string }[] | undefined,
) {
  const image = files?.find((file) => file.mimeType.startsWith("image/"));
  return image ? projectAssetUrl(image.thumbnailUrl ?? image.url) : null;
}
