import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { HeaderHostContext } from "@/components/common/header-actions";
import { PageHeader } from "@/components/common/page-header";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("a view under the shared header (H55)", () => {
  it("puts only its action, handler attached, on that header's row", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const container = document.body.appendChild(document.createElement("div"));
    const add = vi.fn();
    const root = createRoot(container);
    act(() =>
      root.render(
        <HeaderHostContext value={host}>
          <PageHeader
            title="Merch"
            state="2 items"
            primaryAction={
              <button type="button" onClick={add}>
                Add
              </button>
            }
          />
        </HeaderHostContext>,
      ),
    );
    expect(container.querySelector("header, button")).toBeNull();
    expect(host.textContent).toBe("Add");
    act(() => host.querySelector("button")?.click());
    expect(add).toHaveBeenCalledOnce();
    act(() => root.unmount());
    host.remove();
    container.remove();
  });
});
