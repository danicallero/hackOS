import type { Capability } from "@hackos/shared/capabilities";
import { getAllByLabelText, queryAllByRole } from "@testing-library/dom";
import userEvent, { PointerEventsCheckLevel } from "@testing-library/user-event";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import { Providers } from "@/components/providers";
import { type MessageKey, translateMessage } from "@/lib/i18n";
import { setServerStateIdentity } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import type { Me } from "@/lib/types";
import { resetViewedEdition } from "@/lib/viewed-edition";
import { setupBrowserStorage } from "@/test/memory-storage";
import { apiFailure, setupNetwork } from "@/test/network";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";

type Name = string | RegExp;

/** The English text a person reads for a message key. */
export const text = (key: MessageKey, values?: Record<string, string | number>) =>
  translateMessage("en", key, values);

/** What the page says, without the inline scripts. */
export function pageText() {
  const page = document.body.cloneNode(true) as HTMLElement;
  for (const script of page.querySelectorAll("script")) script.remove();
  return page.textContent ?? "";
}

/** Mounts a screen inside the app's real providers; only the network and the router are fake. */
export function setupScreen() {
  setupBrowserStorage();
  const net = setupNetwork();
  const dom = setupReactRoot();
  const user = userEvent.setup({
    delay: null,
    // The class that lets a notice be pressed over an open dialog is CSS, which jsdom does not load.
    pointerEventsCheck: PointerEventsCheckLevel.Never,
  });

  beforeEach(() => {
    stubRadixPointerMethods();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    window.history.replaceState(null, "", "/");
  });
  afterEach(() => {
    act(() => toast.clear());
    setServerStateIdentity(null);
    resetViewedEdition();
  });

  /** Retries through React updates until the assertion holds. */
  async function until<T>(check: () => T | Promise<T>): Promise<T> {
    const deadline = Date.now() + 5_000;
    for (;;) {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      try {
        return await check();
      } catch (error) {
        if (Date.now() > deadline) throw error;
      }
    }
  }

  /** `me: null` opens it signed out. */
  async function open(
    screen: ReactNode,
    capabilities: Capability[] = [],
    me: Partial<Me> | null = {},
  ) {
    net.reply(
      "GET /api/me",
      me
        ? { id: 1, language: "en", capabilities, hasEventAccess: true, ...me }
        : () => apiFailure(401, "unauthorized"),
    );
    // Signed in, the language comes with the account, which also tells when the session is ready.
    window.__hackosInitialLanguage = me ? undefined : "en";
    await act(async () => dom.root.render(<Providers>{screen}</Providers>));
    await until(() => {
      if (document.documentElement.lang !== "en") throw new Error("The session never loaded");
    });
  }

  const find = (role: string, name: Name) =>
    until(() => {
      const found = queryAllByRole(document.body, role, { name, hidden: true }).at(-1);
      if (!found) throw new Error(`No ${role} named ${name} in:\n${pageText()}`);
      return found;
    });
  const press = (target: Element) => act(async () => user.click(target));
  const click = async (role: string, name: Name) => press(await find(role, name));

  return {
    net,
    dom,
    user,
    until,
    open,
    find,
    press,
    click,
    async type(label: string, value: string) {
      const field = await until(
        () =>
          getAllByLabelText(document.body, label, { exact: false, selector: "input, textarea" }).at(
            -1,
          ) as HTMLElement,
      );
      await act(async () => {
        await user.clear(field);
        if (value) await user.type(field, value);
      });
    },
    shows: (content: string) =>
      until(() => {
        if (!pageText().includes(content))
          throw new Error(`Not on screen: ${content}\n${pageText()}`);
      }),
    has: (role: string, name: Name) =>
      queryAllByRole(document.body, role, { name, hidden: true }).length > 0,
  };
}
