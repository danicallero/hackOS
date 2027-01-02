import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, shellUser, test } from "./fixtures";
import { coherenceProblems } from "./screen-coherence";

type Recorded = {
  recordedAt: string;
  paths: string[];
  responses: Record<string, { status: number; body: unknown }>;
};
const HERE = dirname(fileURLToPath(import.meta.url));
const recorded: Recorded = JSON.parse(readFileSync(resolve(HERE, "screens.json"), "utf8"));
const APP = resolve(HERE, "../../apps/web/src/app/(app)");
const RECORD = "record it: docs/testing/ui-testing.md § Every screen, checked as drawn";

const pages = readdirSync(APP, { recursive: true })
  .map(String)
  .filter((file) => /(^|\/)page\.tsx$/.test(file))
  .map((file) => `/${file.replace(/\/?page\.tsx$/, "").replace(/\([^)]*\)\//g, "")}`)
  .sort();
const pathsOf = (pattern: string) => {
  const route = new RegExp(`^${pattern.replace(/\[[^\]]+\]/g, "[^/]+")}$`);
  return recorded.paths.filter((path) => route.test(path.split("?")[0]));
};

/** The account and the event stay, or the page has nobody to draw for. */
const KEPT = /^\/api\/(?:me|auth|event|public\/event|editions|onboarding)(?:\/|$)/;
/** The same answer from an event where nobody has added anything yet. */
function emptied(body: unknown): unknown {
  if (Array.isArray(body)) return [];
  if (body === null || typeof body !== "object") return body;
  return Object.fromEntries(
    Object.entries(body).map(([key, value]) => {
      if (Array.isArray(value)) return [key, []];
      return [key, key === "total" ? 0 : value];
    }),
  );
}

/** docs/design/ui-standard.md § Coherence (H55). A new page.tsx is checked without being listed here. */
const cases = pages.flatMap((pattern) => [
  { pattern, empty: false },
  // A record is never empty; a list is, on its first day.
  ...(pattern.includes("[") ? [] : [{ pattern, empty: true }]),
]);
for (const { pattern, empty } of cases)
  test(`${pattern} says each thing once${empty ? ", with nothing in it" : ""}`, async ({
    page,
  }) => {
    const paths = pathsOf(pattern);
    expect(paths.length, `${pattern} has no recorded data; ${RECORD}`).toBeGreaterThan(0);
    test.setTimeout(20_000 + paths.length * 10_000);
    const unknown = new Set<string>();
    // A calendar asks for the days around today, and the answers are saved with those days.
    await page.clock.setFixedTime(recorded.recordedAt);
    await page.addInitScript(() => {
      localStorage.setItem("hackos-language", "en");
      localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    });
    await page.route("**/api/**", (route) => {
      const url = new URL(route.request().url());
      // Left open, as a live connection is. The preview of /tv/control opens the public one when its
      // /api/me is slow to answer.
      if (url.pathname.endsWith("/stream")) return;
      const answer = recorded.responses[url.pathname + url.search];
      if (answer) {
        const json = empty && !KEPT.test(url.pathname) ? emptied(answer.body) : answer.body;
        return route.fulfill({ status: answer.status, json });
      }
      if (route.request().method() === "GET") unknown.add(url.pathname + url.search);
      return route.fulfill({ status: 404, json: { error: { code: "not_found", message: "" } } });
    });
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("main h1:visible").first()).toBeVisible();
      await expect(page.locator("main [aria-busy=true]")).toHaveCount(0);
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await expect
          .poll(() => coherenceProblems(page), { message: `${path} at ${width} px` })
          .toEqual([]);
      }
    }
    if (!empty) expect([...unknown], `requests without a recorded answer; ${RECORD}`).toEqual([]);
  });

test("each rule catches the mistake it is for", async ({ page }) => {
  await page.goto("/design-system?view=button");
  await expect(page.locator("main h1:visible").first()).toBeVisible();
  await page.evaluate(() => {
    const nav =
      '<nav data-slot="underline-nav" style="height:40px"><a aria-current="page">Stands</a></nav>';
    document.body.innerHTML = `<main>
      <header data-slot="page-header"><h1>Companies</h1><button>Create company</button>${nav}</header>
      <h2 style="margin-top:32px">Stands</h2>
      <div data-slot="empty-state" data-empty-art="stand">No companies</div>
      <div><button>Create company</button></div>
      <div data-slot="empty-state" data-empty-art="stand" style="min-height:300px">No stands</div>
      <h2>Team</h2><h2>Team</h2>
      <div>Pending <span data-slot="count-chip">0</span></div>
      <section><div><label for="name">Name</label><input id="name" placeholder="Name"></div>
      <div style="padding-top:20px"><label for="notes">Notes</label><textarea id="notes"></textarea></div></section>
      <input type="search" placeholder="Search companies…">
      <div role="alert"><div data-slot="empty-state">Not loaded</div></div>
      <div data-slot="split-button"><button style="border-radius:9px">Export</button><button style="border-radius:9px" aria-label="More exports">v</button></div>
      <p style="text-transform:uppercase">Overview</p></main>`;
  });
  expect(await coherenceProblems(page)).toEqual([
    'two buttons named "Create company"',
    '"Not loaded" instead of the content',
    '"Exportv" drawn as two buttons',
    'the heading "Team" twice',
    'the heading "Stands" repeats the open view',
    'a count of zero in "Pending 0"',
    '"No stands" as tall as a page, in a section',
    'the drawing "stand" twice',
    'a placeholder that repeats its label, "Name"',
    'an ellipsis in the search "Search companies…"',
    '"Overview" in capitals',
    'the field "Notes" set apart',
    "the content starts 32 px below the views",
  ]);
});

test("a checkbox starts on the text edge of its column", async ({ page }) => {
  await page.route("**/api/me", (route) => route.fulfill({ json: shellUser }));
  await page.goto("/design-system?view=checkbox");
  const box = page.locator('main [data-slot="checkbox"]').first();
  await expect(box).toBeVisible();
  const offset = await box.evaluate((element) => {
    const line = element.parentElement as HTMLElement;
    const drawn = Number.parseFloat(getComputedStyle(element, "::before").width);
    const target = element.getBoundingClientRect();
    return target.left + (target.width - drawn) / 2 - line.getBoundingClientRect().left;
  });
  expect(offset).toBeCloseTo(0, 0);
});
