import { useEffect } from "react";

/** How much a page zoom below 100 % shrinks what is drawn, as the factor that undoes it. */
export function pageZoomInverse(layoutWidth: number, windowWidth: number): number {
  if (!layoutWidth || !windowWidth) return 1;
  const factor = layoutWidth / windowWidth;
  // Rounded up: 15.9 px still zooms.
  return factor > 1.01 ? Math.ceil(factor * 100) / 100 : 1;
}

/**
 * docs/design/ui-standard.md §2: iOS judges a field by the size it is drawn at. With Safari's page zoom at
 * 75 %, 16 px are drawn at 12, so focusing the field zooms the page in. `--font-size-touch-field`
 * grows by this factor.
 */
export function usePageZoom() {
  useEffect(() => {
    if (!window.CSS?.supports("-webkit-touch-callout", "none")) return;
    const root = document.documentElement;
    const measure = () =>
      root.style.setProperty(
        "--page-zoom-inverse",
        String(pageZoomInverse(root.clientWidth, window.outerWidth)),
      );
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
}
