import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { ContextualError } from "@/components/common/contextual-error";
import { MoreMenu } from "@/components/common/more-menu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { setupReactRoot } from "@/test/react-root";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

describe("MoreMenu (H72)", () => {
  const dom = setupReactRoot();
  const trigger = () => dom.container.querySelector("button") as HTMLButtonElement;
  const press = (target: Element, key: string) =>
    act(async () => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });

  it("passes the caller's props to the trigger and names it", () => {
    act(() =>
      dom.root.render(
        <MoreMenu data-judging-anchor="view-project" id="menu">
          <DropdownMenuItem>Edit</DropdownMenuItem>
        </MoreMenu>,
      ),
    );
    expect(trigger().getAttribute("aria-label")).toBe("moreActions");
    expect(trigger().dataset.judgingAnchor).toBe("view-project");
    expect(trigger().id).toBe("menu");
  });

  it("returns focus to the trigger when it closes", async () => {
    act(() =>
      dom.root.render(
        <MoreMenu label="Row menu">
          <DropdownMenuItem>Edit</DropdownMenuItem>
        </MoreMenu>,
      ),
    );
    trigger().focus();
    await press(trigger(), "Enter");
    const menu = document.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    await press(menu as Element, "Escape");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it("replaces the dots with the spinner while an action runs", () => {
    act(() =>
      dom.root.render(
        <MoreMenu loading>
          <DropdownMenuItem>Edit</DropdownMenuItem>
        </MoreMenu>,
      ),
    );
    expect(trigger().getAttribute("aria-disabled")).toBe("true");
    act(() => {
      trigger().dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
      trigger().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowDown" }));
    });
    expect(document.querySelector("[role=menu]")).toBeNull();
    expect(trigger().querySelectorAll("svg")).toHaveLength(1);
  });
});

describe("ContextualError (H72)", () => {
  const dom = setupReactRoot();

  it("names what failed and can be dismissed, without offering Retry on its own", () => {
    const onDismiss = vi.fn();
    act(() =>
      dom.root.render(<ContextualError title="Export" message="Not found" onDismiss={onDismiss} />),
    );
    const alert = dom.container.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe("ExportNot found");
    const buttons = [...(alert?.querySelectorAll("button") ?? [])];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["dismissError"]);
    act(() => buttons[0]?.click());
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
