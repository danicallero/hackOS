/** @import { CampaignFormat } from "@hackos/shared/campaign-render" */

/**
 * The preview: one composition at its real size, scaled to fit.
 * @param {HTMLElement} stage
 * @param {(scale: number) => void} onScale
 */
export function createStage(stage, onScale) {
  /**
   * @type {{
   *   box: HTMLElement,
   *   frame: HTMLIFrameElement,
   *   format: CampaignFormat,
   *   animations: Animation[],
   * } | null}
   */
  let shown = null;
  let moment = 0;
  let latest = 0;

  function rescale() {
    if (!shown) return;
    const { box, frame, format } = shown;
    const { clientWidth, clientHeight } = stage;
    const scale = Math.min(clientWidth / format.width, clientHeight / format.height, 1);
    const width = format.width * scale;
    const height = format.height * scale;
    frame.style.transform = `scale(${scale})`;
    // Whole pixels: half a pixel blurs every edge of the piece.
    Object.assign(box.style, {
      width: `${width}px`,
      height: `${height}px`,
      left: `${Math.round((clientWidth - width) / 2)}px`,
      top: `${Math.round((clientHeight - height) / 2)}px`,
    });
    const safe = /** @type {HTMLElement} */ (box.lastElementChild);
    for (const [side, inset] of Object.entries(format.safe)) {
      safe.style.setProperty(side, `${inset * scale}px`);
    }
    onScale(scale);
  }

  /**
   * Puts every animation at one moment, as the renderer does for each frame.
   * @param {number} seconds
   */
  function holdAt(seconds) {
    moment = seconds;
    for (const animation of shown?.animations ?? []) animation.currentTime = seconds * 1000;
  }
  new ResizeObserver(rescale).observe(stage);

  return {
    holdAt,
    /**
     * Loads a composition out of sight and swaps it in once its fonts and images are ready,
     * so typing never flashes. Only the last one asked for is ever shown,
     * at the moment the one before it was; the others give null.
     * @param {string} id
     * @param {CampaignFormat} format
     */
    async show(id, format) {
      latest += 1;
      const mine = latest;
      const frame = document.createElement("iframe");
      frame.title = "Piece";
      frame.tabIndex = -1;
      frame.setAttribute("sandbox", "allow-same-origin");
      frame.width = String(format.width);
      frame.height = String(format.height);
      frame.src = `/preview/${encodeURIComponent(id)}/`;
      const safe = document.createElement("div");
      safe.className = "safe";
      const box = document.createElement("div");
      box.className = "piece loading";
      box.append(frame, safe);
      const loaded = new Promise((resolve) => {
        frame.addEventListener("load", resolve, { once: true });
      });
      stage.append(box);
      await loaded;
      // Taken once and kept: the document stops listing an animation that has ended, and the
      // way back to the start would miss it.
      const animations = frame.contentDocument?.getAnimations() ?? [];
      for (const animation of animations) animation.pause();
      // HyperFrames adds this rule to every page it draws; without it, letters land up to a
      // pixel away from the export.
      frame.contentDocument?.documentElement.style.setProperty(
        "text-rendering",
        "geometricPrecision",
      );
      await frame.contentDocument?.fonts.ready;
      if (mine !== latest) {
        box.remove();
        return null;
      }
      shown?.box.remove();
      shown = { box, frame, format, animations };
      holdAt(moment);
      rescale();
      box.classList.remove("loading");
      stage.classList.remove("outdated");
      return { moves: animations.length > 0 };
    },
    /** The form no longer matches the piece in sight, and there is no new one. */
    outdate() {
      latest += 1;
      stage.classList.add("outdated");
    },
    clear() {
      latest += 1;
      shown?.box.remove();
      shown = null;
    },
  };
}
