import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { shellUser } from "./fixtures";

export const shirtSizeResults = {
  shirt_sizes_confirmed: [
    { value: "M", n: 10 },
    { value: "L", n: 2 },
  ],
};

/** H27: one application scope. */
export async function stubStatistics(
  page: Page,
  {
    panelKeys,
    results,
    respond = () => undefined,
  }: {
    panelKeys: string[];
    results: Record<string, unknown>;
    respond?: (path: string) => unknown;
  },
) {
  const bodies: Record<string, unknown> = {
    "/api/me": { ...shellUser, capabilities: [CAPABILITIES.LOGISTICS_STATS] },
    "/api/statistics/scopes": {
      scopes: [
        { key: "application:1", kind: "application", id: 1, name: "Participants", panelKeys },
      ],
    },
    "/api/statistics/query": {
      panel_keys: panelKeys,
      ...results,
    },
  };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    await route.fulfill({ json: bodies[path] ?? respond(path) ?? {} });
  });
}
