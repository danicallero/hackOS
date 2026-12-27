import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IconButton } from "@/components/ui/icon-button";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("IconButton", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("requires an accessible name, shows it as a hint and does not submit forms", async () => {
    const onClick = vi.fn();
    act(() => {
      root.render(
        <form>
          <IconButton label="Remove item" onClick={onClick} />
        </form>,
      );
    });

    const button = container.querySelector<HTMLButtonElement>("button");
    expect(button?.getAttribute("aria-label")).toBe("Remove item");
    expect(button?.hasAttribute("title")).toBe(false);
    expect(button?.type).toBe("button");
    await act(async () => userEvent.setup().click(button as HTMLButtonElement));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("shows its hint to who arrives with the keyboard, not to a focus it is given back", async () => {
    act(() => root.render(<IconButton label="Remove item" />));
    const hint = () => document.querySelector("[data-slot=tooltip-content]");
    const button = container.querySelector("button") as HTMLButtonElement;
    await act(async () => userEvent.setup().click(document.body));
    act(() => button.focus());
    expect(hint()).toBeNull();
    act(() => button.blur());
    await act(async () => userEvent.setup().tab());
    expect(document.activeElement).toBe(button);
    expect(hint()?.textContent).toContain("Remove item");
    expect(button.hasAttribute("aria-describedby")).toBe(false);
  });
});
