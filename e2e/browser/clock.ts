import type { Browser, BrowserContext, BrowserContextOptions } from "@playwright/test";

/**
 * When every test starts. The mocked data has fixed dates, and a screen that compares them with
 * today would change on its own as the real day passes them.
 */
const TEST_START = Date.parse("2026-12-15T10:00:00.000Z");

let offset = TEST_START - Date.now();

/** The time in the pages of the running test, for data relative to today. It keeps running. */
export const now = () => Date.now() + offset;

/** Before each test, so the time does not depend on how long the ones before it took. */
export function restartClock() {
  offset = TEST_START - Date.now();
}

export async function pinClock(context: BrowserContext) {
  await context.addInitScript((shift) => {
    const RealDate = Date;
    const shiftedNow = () => RealDate.now() + shift;
    globalThis.Date = new Proxy(RealDate, {
      construct: (target, args, newTarget) =>
        Reflect.construct(target, args.length > 0 ? args : [shiftedNow()], newTarget),
      apply: () => new RealDate(shiftedNow()).toString(),
      get: (target, key) => (key === "now" ? shiftedNow : Reflect.get(target, key)),
    });
  }, offset);
}

/** Another browser of the same test, at the same time as its first one. */
export async function newContext(browser: Browser, options?: BrowserContextOptions) {
  const context = await browser.newContext(options);
  await pinClock(context);
  return context;
}
