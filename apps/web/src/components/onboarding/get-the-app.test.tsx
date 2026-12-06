import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
// Only GetTheApp is under test; the step module's other imports are not needed.
vi.mock("@/components/onboarding/social-sharing", () => ({ SocialSharing: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("GetTheApp", () => {
  it("links both store listings in a new tab", async () => {
    const { GetTheApp, APP_STORE_LINKS } = await import("@/components/onboarding/onboarding-steps");
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<GetTheApp />));
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual([APP_STORE_LINKS.ios, APP_STORE_LINKS.android]);
    for (const a of container.querySelectorAll("a"))
      expect(a.getAttribute("target")).toBe("_blank");
    act(() => root.unmount());
  });
});
