import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { shellUser } from "./fixtures";

/** H8: the roles pages for someone who manages permissions, in English. */
export async function stubRolesPage(
  page: Page,
  names: string[],
  {
    capabilities = [],
    enterprises = [],
    members = [],
  }: { capabilities?: string[]; enterprises?: object[]; members?: number[] } = {},
) {
  const roles = names.map((name, i) => ({
    id: i + 1,
    name,
    position: names.length * 10 - i,
    isVisible: true,
    isProtected: false,
    isSeeded: false,
    eventAccess: false,
    deletedAt: null,
    memberIds: members,
    capabilities: capabilities.map((capability) => ({ capability, state: "allow" })),
  }));
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: [CAPABILITIES.PERMISSIONS_MANAGE] },
      });
    if (path === "/api/roles") return route.fulfill({ json: roles });
    if (path === "/api/role-templates" || path === "/api/role-grant-rules")
      return route.fulfill({ json: [] });
    if (path === "/api/users")
      return route.fulfill({
        json: {
          users: members.map((id) => ({
            id,
            name: `Person ${id}`,
            surname: "Example",
            email: `p${id}@example.com`,
          })),
          total: members.length,
        },
      });
    if (path === "/api/enterprises") return route.fulfill({ json: { enterprises } });
    if (path === "/api/realtime/stream" || path === "/api/events/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    return route.fulfill({ json: {} });
  });
}
