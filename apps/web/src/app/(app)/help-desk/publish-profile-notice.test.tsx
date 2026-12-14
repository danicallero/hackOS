import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublishProfileNotice } from "./publish-profile-notice";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const env = vi.hoisted(() => ({
  canOffer: true,
  profile: { eligible: true, published: false } as
    | { eligible: boolean; published: boolean }
    | undefined,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/help-desk/requests/4",
  useSearchParams: () => new URLSearchParams("from=/help-desk?tab=claims"),
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({ useCan: () => env.canOffer }));
vi.mock("@/hooks/use-own-helper-profile", () => ({
  useOwnHelperProfile: () => ({ data: env.profile }),
}));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  Object.assign(env, { canOffer: true, profile: { eligible: true, published: false } });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const render = () => act(async () => root.render(<PublishProfileNotice />));

describe("PublishProfileNotice (H61, H66)", () => {
  it("links to Mentoring and carries the way back", async () => {
    await render();
    const href = new URL(container.querySelector("a")!.href);
    expect(`${href.pathname}?tab=${href.searchParams.get("tab")}`).toBe(
      "/settings/profile?tab=mentoring",
    );
    expect(href.searchParams.get("next")).toBe(
      "/help-desk/requests/4?from=%2Fhelp-desk%3Ftab%3Dclaims",
    );
  });
  it.each([
    ["published", true, { eligible: true, published: true }],
    ["not eligible", true, { eligible: false, published: false }],
    ["still loading", true, undefined],
    ["without the offer capability", false, { eligible: true, published: false }],
  ])("is absent when %s", async (_name, canOffer, profile) => {
    Object.assign(env, { canOffer, profile });
    await render();
    expect(container.textContent).toBe("");
  });
});
