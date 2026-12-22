import { expect, test } from "@playwright/test";

// H55: a drawing that overhangs its filter region renders cut off.
test("every empty-state drawing fits inside its filter regions", async ({ page }) => {
  await page.route("**/api/**", (route) => route.fulfill({ json: {} }));
  await page.goto("/design-system?view=empty-art");
  await expect(page.locator("#empty-art li").first()).toBeVisible();
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll("#empty-art li")].flatMap((item) => {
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
        return [
          [x, y],
          [x + width, y],
          [x, y + height],
          [x + width, y + height],
        ].map(([px, py]) => {
          const point = new DOMPoint(px, py).matrixTransform(matrix);
          return { x: point.x, y: point.y, pad };
        });
      });
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const pad = Math.max(...points.map((point) => point.pad));
      return [...svg.querySelectorAll("filter")]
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
        .map(() => item.textContent?.trim());
    }),
  );
  expect(clipped).toEqual([]);
});
