import { readdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

// The answers of a seeded local API, so screen-coherence.spec.ts draws every page with data (H55).
// How to run it: docs/testing/ui-testing.md § Every screen, checked as drawn.
const { WEB_URL = "http://localhost:3001", RECORD_EMAIL, RECORD_PASSWORD } = process.env;
if (!RECORD_EMAIL || !RECORD_PASSWORD) throw new Error("Set RECORD_EMAIL and RECORD_PASSWORD");
if (!/^http:\/\/localhost[:/]/.test(`${WEB_URL}/`)) throw new Error("Record only a local server");

const APP = "apps/web/src/app/(app)";
const OUTPUT = "e2e/browser/screens.json";
const SETTLE = 1_200;
// Accounts with something to show in the pages that no list links to.
const SAMPLE = { userId: "5" };
const PRIVATE = /token|secret|password|ipAddress|userAgent/i;
const scrub = (value) =>
  JSON.parse(JSON.stringify(value, (key, item) => (PRIVATE.test(key) && item ? "recorded" : item)));

const patterns = readdirSync(APP, { recursive: true })
  .map(String)
  .filter((file) => /(^|\/)page\.tsx$/.test(file))
  .map((file) => `/${file.replace(/\/?page\.tsx$/, "").replace(/\([^)]*\)\//g, "")}`);
const matches = (path) => (pattern) =>
  new RegExp(`^${pattern.replace(/\[[^\]]+\]/g, "[^/]+")}$`).test(path);

const browser = await chromium.launch();
const context = await browser.newContext({ locale: "en-GB", reducedMotion: "reduce" });
await context.addInitScript(() => localStorage.setItem("hackos-language", "en"));
const page = await context.newPage();
await page.goto(`${WEB_URL}/login`);
await page.locator("input[type=email]").fill(RECORD_EMAIL);
await page.locator("input[type=password]").fill(RECORD_PASSWORD);
await page.locator("form button[type=submit]").click();
await page.waitForURL((url) => !url.pathname.startsWith("/login"));

const responses = {};
const found = new Set();
const untitled = [];
const queue = patterns.filter((pattern) => !pattern.includes("["));
async function visit() {
  const tab = await context.newPage();
  const reading = [];
  // The browser allows six connections per server, and each live channel would keep one.
  await tab.route("**/api/**", (route) =>
    route.request().resourceType() === "eventsource" ? route.abort() : route.continue(),
  );
  tab.on("response", (response) => {
    const url = new URL(response.url());
    const json = response.headers()["content-type"]?.includes("json");
    if (response.request().method() !== "GET" || !url.pathname.startsWith("/api/") || !json) return;
    reading.push(
      response.json().then((body) => {
        responses[url.pathname + url.search] = { status: response.status(), body: scrub(body) };
      }),
    );
  });
  while (queue.length > 0) {
    const path = queue.shift();
    if (found.has(path)) continue;
    found.add(path);
    await tab.goto(WEB_URL + path);
    const title = tab.locator("main h1:visible").first();
    if (
      !(await title.waitFor({ timeout: 15_000 }).then(
        () => true,
        () => false,
      ))
    )
      untitled.push(path);
    await tab.waitForTimeout(SETTLE);
    const links = await tab
      .locator("main a[href^='/'], main a[href^='?']")
      .evaluateAll((anchors) => anchors.map(({ pathname, search }) => pathname + search));
    for (const link of links) {
      const [pathname, search] = link.split("?");
      const view =
        search !== undefined &&
        pathname === path.split("?")[0] &&
        /^(view|tab)=[^&]+$/.test(search);
      const pattern = patterns.find(matches(pathname));
      const first =
        pattern && ![...found, ...queue].some((seen) => matches(seen.split("?")[0])(pattern));
      if (view || first) queue.push(view ? link : pathname);
    }
  }
  await Promise.all(reading);
  await tab.close();
}
const visitAll = () => Promise.all(Array.from({ length: 6 }, visit));
const unopened = () =>
  patterns.filter((pattern) => ![...found].some((path) => matches(path.split("?")[0])(pattern)));
await visitAll();
queue.push(
  ...unopened().map((pattern) =>
    pattern.replace(/\[([^\]]+)\]/g, (_, name) => SAMPLE[name] ?? "1"),
  ),
);
await visitAll();
await browser.close();

const sorted = (record) =>
  Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(
  OUTPUT,
  `${JSON.stringify({ paths: [...found].sort(), responses: sorted(responses) }, null, 1)}\n`,
);
console.log(`${found.size} screens, ${Object.keys(responses).length} answers in ${OUTPUT}`);
if (untitled.length > 0) {
  console.error(`No title on: ${untitled.join(", ")}`);
  process.exit(1);
}
