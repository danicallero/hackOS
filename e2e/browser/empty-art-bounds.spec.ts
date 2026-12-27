import { expect, test } from "@playwright/test";
import { EMILIA_BOX } from "../../packages/shared/src/mascot-art";

// H55: a drawing that overhangs its filter region, or the box the app draws it in, renders cut off.
test("every empty-state drawing fits inside its filter regions and the app's box", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "firefox", "Its getScreenCTM leaves out the origin of a fill-box");
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  await page.goto("/design-system?view=illustrations");
  await expect(page.locator("li[data-art]").first()).toBeVisible();
  const clippedAt = (time: number) =>
    page.evaluate(
      ({ currentTime, box }) => {
        for (const animation of document.getAnimations()) {
          animation.pause();
          animation.currentTime = currentTime;
        }
        return [...document.querySelectorAll("li[data-art]")].flatMap((item) => {
          const svg = item.querySelector("svg");
          const toCanvas = svg?.getScreenCTM()?.inverse();
          if (!svg || !toCanvas) return [];
          // Half of each filter's largest displacement.
          const jitter = 2.8 / 2 + 1.2 / 2;
          const points = [
            ...svg.querySelectorAll<SVGGraphicsElement>("g path, g circle, g ellipse"),
          ].flatMap((shape) => {
            const matrix = toCanvas.multiply(shape.getScreenCTM() as DOMMatrix);
            const style = getComputedStyle(shape);
            const stroke = style.stroke === "none" ? 0 : Number.parseFloat(style.strokeWidth) / 2;
            const pad = stroke * Math.hypot(matrix.a, matrix.b) + jitter;
            const { x, y, width, height } = shape.getBBox();
            const inner = shape.ownerSVGElement as SVGSVGElement;
            const parent = inner.parentNode as SVGGraphicsElement;
            const offset = inner !== svg && toCanvas.multiply(parent.getScreenCTM() as DOMMatrix);
            // Only an inner canvas laid straight on the drawing shares its coordinates.
            const onCanvas = offset && Math.abs(offset.a - 1) + Math.abs(offset.b) < 0.001;
            const inside = (value: number, from: SVGAnimatedLength, size: SVGAnimatedLength) =>
              Math.min(
                Math.max(value, from.baseVal.value),
                from.baseVal.value + size.baseVal.value,
              );
            return [
              [x, y],
              [x + width, y],
              [x, y + height],
              [x + width, y + height],
            ].map(([px, py]) => {
              const point = new DOMPoint(px, py).matrixTransform(matrix);
              // What an inner canvas cuts away is never drawn, so it cannot be cut off.
              return onCanvas
                ? {
                    x: inside(point.x, inner.x, inner.width),
                    y: inside(point.y, inner.y, inner.height),
                    pad,
                  }
                : { x: point.x, y: point.y, pad };
            });
          });
          const xs = points.map((point) => point.x);
          const ys = points.map((point) => point.y);
          const pad = Math.max(...points.map((point) => point.pad));
          const inApp = points.every(({ x, y, pad: reach }) => {
            const stroke = reach - jitter;
            return (
              x - stroke >= box.x &&
              y - stroke >= box.y &&
              x + stroke <= box.x + box.width &&
              y + stroke <= box.y + box.height
            );
          });
          const name = item.textContent?.trim();
          const inRegions = [...svg.querySelectorAll("filter")]
            .filter((filter) => {
              const left = filter.x.baseVal.value;
              const top = filter.y.baseVal.value;
              return (
                Math.min(...xs) - pad < left ||
                Math.min(...ys) - pad < top ||
                Math.max(...xs) + pad > left + filter.width.baseVal.value ||
                Math.max(...ys) + pad > top + filter.height.baseVal.value
              );
            })
            .map(() => `${name} (web)`);
          return inApp ? inRegions : [...inRegions, `${name} (app)`];
        });
      },
      { currentTime: time, box: EMILIA_BOX },
    );
  for (let time = 0; time <= 4000; time += 200)
    expect(await clippedAt(time), `at ${time} ms`).toEqual([]);
});

test("a drawing plays again while the mouse is on it (H38)", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  await page.goto("/design-system?view=illustrations");
  const running = (item: ReturnType<typeof page.locator>) =>
    item.evaluate(
      (node) =>
        node.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length,
    );
  for (const kind of ["queueWaiting", "queueGetReady", "party"]) {
    const item = page.locator(`li[data-art="${kind}"]`).first();
    await item.scrollIntoViewIfNeeded();
    await expect.poll(() => running(item), { timeout: 8000 }).toBe(0);
    await item.hover();
    await expect.poll(() => running(item)).toBeGreaterThan(0);
    await page.mouse.move(0, 0);
    await expect.poll(() => running(item)).toBe(0);
  }
});
