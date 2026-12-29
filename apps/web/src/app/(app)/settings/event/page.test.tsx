import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnsavedChangesContext } from "@/hooks/use-unsaved-changes-guard";
import { hintOf } from "@/test/hint";
import EventSettingsPage from "./page";

// #932

let search = "";
let caps = new Set<string>();
const replace = vi.fn();
const push = vi.fn();
const redirect = vi.fn((href: string) => {
  throw new Error(`redirect:${href}`);
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ replace, push, back: vi.fn() }),
  redirect: (href: string) => redirect(href),
  usePathname: () => "/settings/event",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/session", () => ({ useCan: (cap: string) => caps.has(cap) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("./event-config-context", () => ({
  EventConfigProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("./event-tab", () => ({ EventTab: () => <div data-testid="event-form" /> }));
vi.mock("./brand-tab", () => ({ BrandTab: () => <div data-testid="brand" /> }));
vi.mock("./venue-tab", () => ({
  VenueTab: ({ onDirtyChange }: { onDirtyChange: (dirty: boolean) => void }) => (
    <button type="button" data-testid="venue-form" onClick={() => onDirtyChange(true)} />
  ),
}));
vi.mock("./wallet-tab", () => ({ WalletTab: () => <div data-testid="wallet-form" /> }));
vi.mock("./invites-tab", () => ({ InvitesTab: () => null }));
vi.mock("./notifications-tab", () => ({ NotificationsTab: () => null }));
vi.mock("./reset-judging-data-tab", () => ({ ResetJudgingDataTab: () => null }));

const confirmSpy = vi.fn();
const register = () => () => {};
let pushState: ReturnType<typeof vi.spyOn>;
let historyBack: ReturnType<typeof vi.spyOn>;
let container: HTMLDivElement;
let root: Root;

async function render() {
  await act(async () => {
    root.render(
      <UnsavedChangesContext.Provider value={{ register, confirm: confirmSpy, navigate: push }}>
        <EventSettingsPage />
      </UnsavedChangesContext.Provider>,
    );
  });
}

const navLinks = () => [...container.querySelectorAll("nav a")].map((a) => a.getAttribute("href"));
const backLink = () => container.querySelector<HTMLAnchorElement>("a[data-back-link]");

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  search = "";
  confirmSpy.mockReset().mockResolvedValue(false);
  pushState = vi.spyOn(window.history, "pushState");
  historyBack = vi.spyOn(window.history, "go").mockImplementation(() => {});
  caps = new Set(["event:manage", "wallet:manage"]);
  replace.mockClear();
  push.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  act(() => root.unmount());
  container.remove();
});

describe("EventSettingsPage", () => {
  it("lists only the sections the caller may manage, as deep links, and opens the first", async () => {
    await render();
    expect(navLinks()).toEqual([
      "/settings/event?tab=event",
      "/settings/event?tab=dates",
      "/settings/event?tab=notifications",
      "/settings/event?tab=discord",
      "/settings/event?tab=editions",
      "/settings/event?tab=onboarding",
      "/settings/event?tab=wallet",
    ]);
    expect(container.querySelector("[data-testid=event-form]")).not.toBeNull();
    expect(backLink()).toBeNull();
  });

  it("opens a section from its deep link beside the navigation, marked current", async () => {
    search = "tab=wallet";
    await render();
    expect(container.querySelector("[data-testid=wallet-form]")).not.toBeNull();
    expect(container.querySelector('nav a[aria-current="page"]')?.getAttribute("href")).toBe(
      "/settings/event?tab=wallet",
    );
    expect(backLink()?.getAttribute("href")).toBe("/settings/event");
  });

  it("opens the first section for a ?tab= the caller cannot manage, without writing the URL", async () => {
    search = "tab=venue";
    await render();
    expect(container.querySelector("[data-testid=venue-form]")).toBeNull();
    expect(container.querySelector("[data-testid=event-form]")).not.toBeNull();
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("opens the brand for someone who only manages that", async () => {
    caps = new Set(["brand:manage"]);
    search = "tab=brand";
    await render();
    expect(container.querySelector("[data-testid=brand]")).not.toBeNull();
  });

  it("opens a lone section directly, with no navigation and no way back", async () => {
    caps = new Set(["venue:manage"]);
    await render();
    expect(container.querySelector("[data-testid=venue-form]")).not.toBeNull();
    expect(container.querySelector("nav")).toBeNull();
    expect(backLink()).toBeNull();
  });

  it.each([
    ["tab=projects", "/projects/settings"],
    ["tab=projectForm", "/projects/settings?tab=form"],
    ["tab=projects&view=form", "/projects/settings?tab=form"],
    ["tab=presence", "/certificates/settings?tab=presence"],
    ["tab=certificates", "/users?view=certificates"],
    ["tab=certificates&view=issued", "/certificates"],
    ["tab=certificates&view=types", "/certificates/settings?tab=types"],
  ])("sends the moved ?%s link to its object", async (query, target) => {
    search = query;
    await expect(render()).rejects.toThrow(`redirect:${target}`);
  });

  describe("unsaved-changes guard", () => {
    beforeEach(() => {
      caps = new Set(["event:manage", "venue:manage"]);
      search = "tab=venue";
    });

    const dirtyVenue = async () => {
      await render();
      await act(async () => {
        container.querySelector<HTMLElement>("[data-testid=venue-form]")?.click();
      });
    };

    async function clickNav() {
      let reached = 0;
      const onClick = (e: Event) => {
        reached++;
        e.preventDefault();
      };
      container.addEventListener("click", onClick);
      await act(async () => {
        container.querySelector<HTMLElement>('nav a[href="/settings/event?tab=event"]')?.click();
      });
      container.removeEventListener("click", onClick);
      return reached;
    }

    it("confirms before another section opens over a dirty one", async () => {
      await dirtyVenue();
      expect(await clickNav()).toBe(0);
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      confirmSpy.mockResolvedValue(true);
      expect(await clickNav()).toBe(0);
      expect(push).toHaveBeenCalledTimes(1);
    });

    it("does not ask while the section is clean, and pushes no history entry", async () => {
      await render();
      expect(await clickNav()).toBe(1);
      expect(confirmSpy).not.toHaveBeenCalled();
      expect(pushState).not.toHaveBeenCalled();
    });

    it("keeps edits on browser Back until the user confirms", async () => {
      await dirtyVenue();
      expect(pushState).toHaveBeenCalledTimes(1);
      await render();
      expect(pushState).toHaveBeenCalledTimes(1);

      await act(async () => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(historyBack).not.toHaveBeenCalled();
      expect(pushState).toHaveBeenCalledTimes(2);
      expect(container.querySelector("[data-testid=venue-form]")).not.toBeNull();

      confirmSpy.mockResolvedValue(true);
      await act(async () => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(historyBack).toHaveBeenCalledTimes(1);
    });

    it("clears the flag once the section is left", async () => {
      await dirtyVenue();
      confirmSpy.mockResolvedValue(true);
      search = "tab=event";
      await render();
      confirmSpy.mockClear();
      await act(async () => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      expect(confirmSpy).not.toHaveBeenCalled();

      search = "tab=venue";
      await render();
      expect(await clickNav()).toBe(1);
      expect(confirmSpy).not.toHaveBeenCalled();
    });
  });

  it("gives the narrow way back the page's name and keeps one h1", async () => {
    search = "tab=wallet";
    await render();
    expect(await hintOf(backLink() as Element)).toBe("eventSettings");
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });
});
