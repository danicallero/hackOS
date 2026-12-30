import { readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, sep } from "node:path";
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
const ROWS = 2;
// A question too long for the address. One answer serves every selection.
const READ_BY_POST = new Set(["/api/statistics/query"]);
/** Two rows are enough to compare one with the next. Lists of names, such as permissions, stay whole. */
function sample(value) {
  if (Array.isArray(value)) return typeof value[0] === "object" ? value.slice(0, ROWS) : value;
  if (value === null || typeof value !== "object") return value;
  const cut = Object.values(value).some((item) => sample(item)?.length < item?.length);
  return cut && value.total > ROWS ? { ...value, total: ROWS } : value;
}
const scrub = (body) =>
  JSON.parse(
    JSON.stringify(body, (key, item) => (PRIVATE.test(key) && item ? "recorded" : sample(item))),
  );

const patterns = readdirSync(APP, { recursive: true })
  .map(String)
  .filter((file) => basename(file) === "page.tsx")
  .map((file) => {
    const folders = dirname(file).split(sep);
    return `/${folders.filter((folder) => !/^[.(]/.test(folder)).join("/")}`;
  });
const isParameter = (part) => part.startsWith("[");
const matches = (path) => (pattern) => {
  const parts = path.split("/");
  const expected = pattern.split("/");
  return (
    parts.length === expected.length &&
    expected.every((part, index) => isParameter(part) || part === parts[index])
  );
};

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
  await tab.route("**/api/**", async (route) => {
    const request = route.request();
    // The browser allows six connections per server, and each live channel would keep one.
    const url = new URL(request.url());
    if (url.pathname === "/api/realtime/stream") return route.abort();
    const read = request.method() === "GET" || READ_BY_POST.has(url.pathname);
    if (!read) return route.continue();
    const response = await route.fetch();
    if (!response.headers()["content-type"]?.includes("json")) return route.fulfill({ response });
    const answer = { status: response.status(), body: scrub(await response.json()) };
    responses[url.pathname + url.search] = answer;
    // The page gets the short answer too, so what it asks for next is what the test will ask for.
    return route.fulfill({ status: answer.status, json: answer.body });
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
  await tab.unrouteAll({ behavior: "wait" });
  await tab.close();
}
const visitAll = () => Promise.all(Array.from({ length: 6 }, visit));
const unopened = () =>
  patterns.filter((pattern) => ![...found].some((path) => matches(path.split("?")[0])(pattern)));
await visitAll();
queue.push(
  ...unopened().map((pattern) =>
    pattern
      .split("/")
      .map((part) => (isParameter(part) ? (SAMPLE[part.slice(1, -1)] ?? "1") : part))
      .join("/"),
  ),
);
await visitAll();
await browser.close();

// One answer per line, so a diff names the request that changed.
const byName = (a, b) => (a < b ? -1 : 1);
const answers = Object.keys(responses)
  .sort(byName)
  .map((name) => `${JSON.stringify(name)}: ${JSON.stringify(responses[name])}`);
writeFileSync(
  OUTPUT,
  `{\n"recordedAt": ${JSON.stringify(new Date().toISOString())},\n"paths": ${JSON.stringify([...found].sort(byName))},\n"responses": {\n${answers.join(",\n")}\n}\n}\n`,
);
console.log(`${found.size} screens, ${Object.keys(responses).length} answers in ${OUTPUT}`);
if (untitled.length > 0) {
  console.error(`No title on: ${untitled.join(", ")}`);
  process.exit(1);
}
