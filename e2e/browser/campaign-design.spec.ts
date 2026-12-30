import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "./fixtures";

type Recorded = { responses: Record<string, { status: number; body: unknown }> };
const HERE = dirname(fileURLToPath(import.meta.url));
const { responses }: Recorded = JSON.parse(readFileSync(resolve(HERE, "screens.json"), "utf8"));

/** As the render worker answers: an element with the id of each layer. */
const DRAWN = {
  html: `<!doctype html><body style="margin:0"><div data-design-layer="brand1" style="position:absolute;left:105px;top:484px;width:870px;height:667px"></div><div data-design-layer="text1" style="position:absolute;left:80px;top:80px;width:920px;height:380px"></div>`,
  stillAtSeconds: 0,
};

// H55, #1420
test("dragging a layer moves the drawing itself, lines it up and is undone at once", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/realtime/stream") return;
    if (url.pathname.endsWith("/pieces/2/preview")) return route.fulfill({ json: DRAWN });
    const answer = responses[url.pathname + url.search];
    return answer
      ? route.fulfill({ status: answer.status, json: answer.body })
      : route.fulfill({ status: 404, json: { error: { code: "not_found", message: "" } } });
  });
  await page.goto("/campaigns/1/pieces/2");
  const layer = page.locator('[data-canvas-layer="brand1"]');
  const drawn = page
    .frameLocator("[data-design-canvas] iframe")
    .locator('[data-design-layer="brand1"]');
  await expect(drawn).toHaveCSS("top", "484px");
  const field = (name: string) => page.getByRole("textbox", { name, exact: true });

  const before = await layer.boundingBox();
  if (!before) throw new Error("The layer is on the canvas");
  const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Three pixels off the middle, which is within reach of its line.
  await page.mouse.move(x + 3, y + 20, { steps: 5 });
  await expect(page.locator('[data-guide="x"]')).toBeVisible();
  await expect(drawn).toHaveCSS("left", "105px");
  await expect(drawn).not.toHaveCSS("top", "484px");
  await page.mouse.up();
  await expect(page.locator("[data-guide]")).toHaveCount(0);
  await expect(field("Left")).toHaveValue("105");
  await expect(field("Top")).not.toHaveValue("484");

  await page.keyboard.press("ControlOrMeta+z");
  await expect(field("Top")).toHaveValue("484");
  await expect(drawn).toHaveCSS("top", "484px");

  const corner = await page.locator('[data-handle="1 1"]').boundingBox();
  if (!corner) throw new Error("The selected layer has handles");
  await page.mouse.move(corner.x + 10, corner.y + 10);
  await page.mouse.down();
  await page.mouse.move(corner.x - 90, corner.y - 40, { steps: 5 });
  await page.mouse.up();
  const width = Number(await field("Width").inputValue());
  const height = Number(await field("Height").inputValue());
  expect(width).toBeLessThan(870);
  expect(width / height).toBeCloseTo(870 / 667, 1);
  await page.keyboard.press("Shift+ArrowDown");
  await expect(field("Top")).toHaveValue("494");
});
