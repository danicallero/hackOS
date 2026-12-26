import userEvent from "@testing-library/user-event";
import { act, type ComponentProps, createElement } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const translations = vi.hoisted(() => ({
  dismissCookieNotice: "Dismiss cookie notice",
  cookieNoticeTitle: "A cookie notice",
  cookieNoticeBody: "Cookies help us keep hackOS useful.",
  cookieNoticeJoke: "This notice is legally required.",
  cookieNoticePrivacyLink: "Read our privacy policy",
}));

vi.mock("next/image", () => ({
  default: () => createElement("span", { "data-image-mock": "true" }),
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: ComponentProps<"a">) => <a {...props}>{children}</a>,
}));

vi.mock("@phosphor-icons/react/dist/csr/X", () => ({
  XIcon: (props: ComponentProps<"svg">) => <svg {...props} />,
}));

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: keyof typeof translations) => translations[key],
  }),
}));

import { CookieNotice } from "./cookie-notice";

describe("CookieNotice", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    const storage = new Map<string, string>();
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        clear: () => storage.clear(),
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    });
    window.localStorage.clear();
    Object.assign(translations, {
      dismissCookieNotice: "Dismiss cookie notice",
      cookieNoticeTitle: "A cookie notice",
      cookieNoticeBody: "Cookies help us keep hackOS useful.",
      cookieNoticeJoke: "This notice is legally required.",
      cookieNoticePrivacyLink: "Read our privacy policy",
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("dismisses the notice through its labeled close button", async () => {
    act(() => root.render(<CookieNotice />));

    const user = userEvent.setup();
    const closeButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Dismiss cookie notice"]',
    );

    expect(closeButton).not.toBeNull();
    await act(async () => {
      await user.click(closeButton as HTMLButtonElement);
    });

    expect(container.querySelector("aside")).toBeNull();
    expect(window.localStorage.getItem("hackos.cookie-notice.dismissed")).toBe("true");
  });

  it("still shows and closes when the browser blocks storage", async () => {
    vi.resetModules();
    const { CookieNotice: Notice } = await import("./cookie-notice");
    const blocked = () => {
      throw new DOMException("", "SecurityError");
    };
    Object.defineProperty(window, "localStorage", { configurable: true, get: blocked });
    act(() => root.render(<Notice />));
    const close = container.querySelector('button[aria-label="Dismiss cookie notice"]');
    expect(close).not.toBeNull();
    await act(async () => userEvent.setup().click(close as Element));
    expect(container.querySelector("aside")).toBeNull();
  });

  it("publishes its footprint as page inset while visible and clears it on dismissal (#1179)", async () => {
    const root_ = document.documentElement;
    act(() => root.render(<CookieNotice />));

    // jsdom has no layout: height 0 plus the 16 px viewport margin on both sides.
    expect(root_.style.getPropertyValue("--cookie-notice-inset")).toBe("32px");

    const user = userEvent.setup();
    await act(async () => {
      await user.click(
        container.querySelector('button[aria-label="Dismiss cookie notice"]') as HTMLButtonElement,
      );
    });

    expect(root_.style.getPropertyValue("--cookie-notice-inset")).toBe("");
  });

  it("renders nothing on the server and shows the notice after hydration for new visitors", () => {
    const serverMarkup = renderToString(<CookieNotice />);

    expect(serverMarkup).not.toContain("cookie-notice-title");

    act(() => root.unmount());
    container.innerHTML = serverMarkup;
    act(() => {
      root = hydrateRoot(container, <CookieNotice />);
    });

    expect(container.querySelector("aside")).not.toBeNull();
  });

  it("never mounts the notice for a returning visitor who dismissed it", () => {
    window.localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    const serverMarkup = renderToString(<CookieNotice />);
    expect(serverMarkup).not.toContain("cookie-notice-title");

    act(() => root.unmount());
    container.innerHTML = serverMarkup;
    act(() => {
      root = hydrateRoot(container, <CookieNotice />);
    });

    expect(container.querySelector("aside")).toBeNull();
  });
});
