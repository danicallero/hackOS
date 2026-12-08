import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
// Only GetTheApp is under test; the step module's other imports are not needed.
vi.mock("@/components/onboarding/social-sharing", () => ({ SocialSharing: () => null }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("GetTheApp", () => {
  it("links both store listings in a new tab and the APK download", async () => {
    const { GetTheApp, APP_STORE_LINKS } = await import("@/components/onboarding/onboarding-steps");
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<GetTheApp />));
    const links = [...container.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      APP_STORE_LINKS.ios,
      APP_STORE_LINKS.android,
      APP_STORE_LINKS.apk,
    ]);
    for (const a of links.slice(0, 2)) expect(a.getAttribute("target")).toBe("_blank");
    act(() => root.unmount());
  });
});
