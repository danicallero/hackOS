import type { Capability } from "@hackos/shared/capabilities";
import { getAllByLabelText, queryAllByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import { Providers } from "@/components/providers";
import { type MessageKey, translateMessage } from "@/lib/i18n";
import { setServerStateIdentity } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import type { Me } from "@/lib/types";
import { resetViewedEdition } from "@/lib/viewed-edition";
import { setupBrowserStorage } from "@/test/memory-storage";
import { setupNetwork } from "@/test/network";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";

type Name = string | RegExp;

/** The English text a person reads for a message key. */
export const text = (key: MessageKey, values?: Record<string, string | number>) =>
  translateMessage("en", key, values);

/** Mounts a screen inside the app's real providers; only the network and the router are fake. */
export function setupScreen() {
  setupBrowserStorage();
  const net = setupNetwork();
  const dom = setupReactRoot();
  const user = userEvent.setup({ delay: null });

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
  async function until<T>(check: () => T): Promise<T> {
    const deadline = Date.now() + 5_000;
    for (;;) {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      try {
        return check();
      } catch (error) {
        if (Date.now() > deadline) throw error;
      }
    }
  }

  async function open(screen: ReactNode, capabilities: Capability[] = [], me: Partial<Me> = {}) {
    net.reply("GET /api/me", { id: 1, language: "en", capabilities, hasEventAccess: true, ...me });
    await act(async () => dom.root.render(<Providers>{screen}</Providers>));
    await until(() => {
      if (document.documentElement.lang !== "en") throw new Error("The session never loaded");
    });
  }

  const find = (role: string, name: Name) =>
    until(() => {
      const found = queryAllByRole(document.body, role, { name, hidden: true }).at(-1);
      if (!found) throw new Error(`No ${role} named ${name} in:\n${document.body.textContent}`);
      return found;
    });
  const click = async (role: string, name: Name) => {
    const target = await find(role, name);
    await act(async () => user.click(target));
  };

  return {
    net,
    dom,
    user,
    until,
    open,
    find,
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
        if (!document.body.textContent?.includes(content))
          throw new Error(`Not on screen: ${content}\n${document.body.textContent}`);
      }),
    has: (role: string, name: Name) =>
      queryAllByRole(document.body, role, { name, hidden: true }).length > 0,
  };
}
