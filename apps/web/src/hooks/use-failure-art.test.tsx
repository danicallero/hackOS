import type { MascotArtKind } from "@hackos/shared/mascot-art";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFailureArt } from "./use-failure-art";

function Probe({ art }: { art: MascotArtKind }) {
  return useFailureArt(art);
}
const shown = (art: MascotArtKind) => renderToStaticMarkup(<Probe art={art} />);

describe("the drawing of a failure (H55)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the missing signal on a device without a connection", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(shown("unplugged")).toBe("noSignal");
    expect(shown("lost")).toBe("lost");
  });

  it("stays as asked with a connection, and where nothing says", () => {
    vi.stubGlobal("navigator", { onLine: true });
    expect(shown("unplugged")).toBe("unplugged");
    vi.stubGlobal("navigator", {});
    expect(shown("unplugged")).toBe("unplugged");
  });
});
