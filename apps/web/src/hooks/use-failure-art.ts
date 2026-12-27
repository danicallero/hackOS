import type { MascotArtKind } from "@hackos/shared/mascot-art";
import { useState } from "react";

/**
 * A failure on a device without a connection is not the server's, so it is drawn as such (H55).
 * Read once: the drawing explains the failure on screen, not the connection of each moment.
 */
export function useFailureArt(art: MascotArtKind): MascotArtKind {
  const [offline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  return offline && art === "unplugged" ? "noSignal" : art;
}
