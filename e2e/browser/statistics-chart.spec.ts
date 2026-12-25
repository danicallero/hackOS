import { expect, test } from "./fixtures";
import { stubRealtimeStream } from "./realtime-stub";
import { shirtSizeResults, stubStatistics } from "./statistics-stub";
import { setTheme } from "./theme";

// H27
test("statistics legends show counts and follow the active theme", async ({ page }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await stubStatistics(page, {
    panelKeys: ["shirt-sizes", "food-intolerances"],
    results: { ...shirtSizeResults, food_intolerances_confirmed: [{ value: "None", n: 8 }] },
  });
  await page.goto("/logistics/stats?tab=before");
  const notice = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await notice.isVisible()) await notice.locator("button").click();
  const chart = page.getByRole("img", { name: "T-shirt size distribution", exact: true });
  const options = page.getByRole("button", {
    name: "Options for “T-shirt size distribution”",
    exact: true,
  });
  // Bars are named on their axis, so only the share view has a legend.
  await options.click();
  await page.getByRole("menuitemradio", { name: "Pie", exact: true }).click();
  const legend = chart.locator("svg text").filter({ hasText: /^M$/ }).last();
  await expect(legend).toBeVisible();
  await expect(page.getByRole("list", { name: "T-shirt size distribution" })).toContainText(
    "M: 10",
  );
  // The panel menu is the keyboard route to the legend.
  const mediumFilter = page.getByRole("menuitemcheckbox", { name: "M", exact: true });
  await options.focus();
  await page.keyboard.press("Enter");
  await mediumFilter.focus();
  await page.keyboard.press("Space");
  await expect(mediumFilter).not.toBeChecked();
  await page.keyboard.press("Space");
  await expect(mediumFilter).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(mediumFilter).toHaveCount(0);
  const mediumShown = async () => {
    await options.click();
    const checked = await mediumFilter.isChecked();
    await page.keyboard.press("Escape");
    await expect(mediumFilter).toHaveCount(0);
    return checked;
  };
  // A click during ECharts' re-animation can be missed; clicking only while not yet in the
  // target state means a retry never overshoots.
  const clickLegendUntil = async (checked: boolean) =>
    expect(async () => {
      if ((await mediumShown()) !== checked) {
        const [x, y] = await legend.evaluate((element) => {
          const text = element as SVGGraphicsElement;
          const box = text.getBBox();
          const matrix = text.getScreenCTM();
          if (!matrix) throw new Error("Legend is not painted");
          const point = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(
            matrix,
          );
          return [point.x, point.y];
        });
        await page.mouse.click(x, y);
      }
      expect(await mediumShown()).toBe(checked);
    }).toPass({ intervals: [750, 1000, 1500], timeout: 10_000 });
  await clickLegendUntil(false);
  await clickLegendUntil(true);
  await page.screenshot({ path: testInfo.outputPath("statistics-keyboard-data.png") });
  for (const theme of ["light", "dark", "light"] as const) {
    await setTheme(page, theme);
    await expect(legend).toHaveAttribute(
      "fill",
      theme === "dark" ? "rgb(250,250,250)" : "rgb(3,8,70)",
    );
    // H27: WebKit's actionability quad can overlap the adjacent marker, so hover the SVG text's own point.
    const legendPoint = await legend.evaluate((element) => {
      const text = element as SVGGraphicsElement;
      const box = text.getBBox();
      const matrix = text.getScreenCTM();
      if (!matrix) throw new Error("Legend is not painted");
      const point = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(
        matrix,
      );
      return { x: point.x, y: point.y };
    });
    await page.mouse.move(legendPoint.x, legendPoint.y);
    await expect(chart.locator("div").filter({ hasText: /^10$/ }).last()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`statistics-${theme}-legend.png`) });
    await page.mouse.move(10, 10);
  }
  const point = await chart.locator("svg").evaluate((svg) => {
    const slice = [...svg.querySelectorAll("path")].find((element) => {
      if (element.closest("defs")) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 100 && rect.height > 100;
    });
    if (!slice) throw new Error("No painted statistic slice");
    const length = (slice as SVGPathElement).getTotalLength();
    const rect = slice.getBoundingClientRect();
    void length;
    return { x: rect.x + rect.width * 0.9, y: rect.y + rect.height / 2 };
  });
  await page.mouse.move(point.x, point.y);
  await expect(legend).toHaveCSS("font-weight", "700");
  await page.screenshot({ path: testInfo.outputPath("statistics-chart-hover.png") });
});

// H27
test("application time series show accumulated totals and daily increments", async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await stubStatistics(page, {
    panelKeys: ["applications-over-time", "confirmations-over-time"],
    results: {
      time_series: {
        submissions_by_day: [
          { bucket: "2026-11-01", n: 100 },
          { bucket: "2026-11-03", n: 45 },
          { bucket: "2026-11-04", n: 25 },
        ],
        confirmations_by_day: [
          { bucket: "2026-11-01", n: 50 },
          { bucket: "2026-11-03", n: 20 },
        ],
      },
    },
  });
  await page.goto("/logistics/stats?tab=before");
  const chart = page.getByRole("img", { name: "Applications over time", exact: true });
  await expect(chart.locator("svg")).toBeVisible();
  const values = page.getByRole("list", { name: "Applications over time" });
  await expect(values).toContainText("2 Nov: 100 (+0)");
  await expect(values).toContainText("4 Nov: 170 (+25)");
  const box = await chart.boundingBox();
  if (!box) throw new Error("Missing chart bounds");
  await page.mouse.move(box.x + box.width * 0.66, box.y + 100);
  await expect(
    chart
      .locator("div")
      .filter({ has: page.locator("strong", { hasText: "145" }) })
      .last(),
  ).toBeVisible();
  await expect(chart.locator("small", { hasText: "+45" })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("cumulative-desktop.png") });
  await setTheme(page, "dark");
  await page.screenshot({ path: testInfo.outputPath("cumulative-dark.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.mouse.move(0, 0);
  await page.screenshot({ path: testInfo.outputPath("cumulative-mobile.png") });
});

// H27, #1883
test("projects by challenge never stacks the labels of challenges without projects", async ({
  page,
}, testInfo) => {
  let counts = [0, 0, 0, 0, 0, 0];
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await stubRealtimeStream(page);
  await stubStatistics(page, {
    panelKeys: [],
    results: {},
    respond: (path) =>
      path === "/api/logistics/stats"
        ? {
            accreditedCount: 0,
            currentlyPresent: 0,
            accreditedByRole: [],
            attendanceByRole: [],
            hourly: { accreditations: [], meals: [], activities: [] },
            projects: {
              total: Math.max(...counts),
              challenges: counts.map((projects, index) => ({
                challengeId: index + 1,
                title: `Challenge ${index + 1}`,
                titleI18n: null,
                projects,
              })),
            },
            meals: [],
            activities: [],
          }
        : undefined,
  });
  await page.goto("/logistics/stats?tab=during");
  const projects = page.locator("#projects");
  await expect(projects.getByText("No data yet", { exact: true })).toBeVisible();
  await expect(projects.getByRole("img", { name: "0 projects" })).toHaveCount(0);
  await projects.screenshot({ path: testInfo.outputPath("projects-none.png") });

  counts = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  await page.reload();
  const labels = projects.getByRole("img", { name: "1 project", exact: true }).locator("svg text");
  await expect(labels.filter({ hasText: /^Challenge/ })).toHaveCount(counts.length);
  await page.evaluate(() => document.fonts.ready);
  const boxes = await labels.filter({ hasText: /^Challenge/ }).evaluateAll((nodes) =>
    nodes
      .map((node) => node.getBoundingClientRect())
      .map(({ top, bottom }) => ({ top, bottom }))
      .sort((left, right) => left.top - right.top),
  );
  for (const [index, box] of boxes.slice(1).entries()) {
    expect(box.top).toBeGreaterThanOrEqual(boxes[index].bottom);
  }
  await projects.screenshot({ path: testInfo.outputPath("projects-one.png") });
});
