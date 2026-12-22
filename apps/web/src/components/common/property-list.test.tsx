import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/lib/toast";
import { Property, PropertyList, SelectProperty, TextProperty } from "./property-list";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as typeof globalThis & { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
  StubResizeObserver as unknown as typeof ResizeObserver;

const sizes = [
  { value: "S", label: "S" },
  { value: "M", label: "M" },
];

describe("PropertyList (H55 T2)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    HTMLElement.prototype.hasPointerCapture ??= () => false;
    HTMLElement.prototype.releasePointerCapture ??= () => undefined;
    HTMLElement.prototype.scrollIntoView ??= () => undefined;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  it("saves a pick at once and offers Undo with the previous value", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      root.render(
        <PropertyList title="Details">
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () => user.click(container.querySelector("button[aria-label='Shirt: S']")!));
    const medium = [...document.querySelectorAll('[role="option"]')].find(
      (option) => option.textContent === "M",
    ) as HTMLElement;
    await act(async () => user.click(medium));
    expect(onSave).toHaveBeenCalledWith("M");
    const [, options] = vi.mocked(toast.success).mock.calls[0];
    (options as { action: { onClick: () => void } }).action.onClick();
    expect(onSave).toHaveBeenLastCalledWith("S");
  });

  it("clears a clearable value through the Not set choice", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      root.render(
        <PropertyList title="Details">
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={onSave} clearable />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () => user.click(container.querySelector("button[aria-label='Shirt: S']")!));
    const clear = [...document.querySelectorAll('[role="option"]')].find(
      (option) => option.textContent === "notSet",
    ) as HTMLElement;
    await act(async () => user.click(clear));
    expect(onSave).toHaveBeenCalledWith(null);
  });

  it("closes an open text editor when a select opens in the same list", async () => {
    await act(async () =>
      root.render(
        <PropertyList title="Details">
          <TextProperty label="Notes" value="first" onSave={vi.fn()} />
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={vi.fn()} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(container.querySelector("button[aria-label='Notes: first']")!),
    );
    expect(container.querySelector("input")).not.toBeNull();
    await act(async () => user.click(container.querySelector("button[aria-label='Shirt: S']")!));
    expect(container.querySelector("form")).toBeNull();
  });

  it("reports a failed save and keeps the value", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("nope"));
    await act(async () =>
      root.render(
        <PropertyList title="Details">
          <TextProperty label="DNI" value="1" onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () => user.click(container.querySelector("button[aria-label='DNI: 1']")!));
    const input = document.querySelector("input") as HTMLInputElement;
    await act(async () => user.clear(input));
    await act(async () => user.type(input, "2{Enter}"));
    expect(onSave).toHaveBeenCalledWith("2");
    expect(toast.error).toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("saves multiline text only with the save action and cancels with Escape", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      root.render(
        <PropertyList title="Details">
          <TextProperty label="Notes" value="first" multiline onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(container.querySelector("button[aria-label='Notes: first']")!),
    );
    const input = container.querySelector("textarea")!;
    await act(async () => user.type(input, "{Enter}second"));
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => user.click(container.querySelector("button[aria-label='cancel']")!));
    expect(container.querySelector("textarea")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    await act(async () =>
      user.click(container.querySelector("button[aria-label='Notes: first']")!),
    );
    await act(async () => user.type(container.querySelector("textarea")!, "{Enter}second"));
    await act(async () => user.click(container.querySelector("button[aria-label='save']")!));
    expect(onSave).toHaveBeenCalledWith("first\nsecond");
    await act(async () =>
      user.click(container.querySelector("button[aria-label='Notes: first']")!),
    );
    await act(async () => user.keyboard("{Escape}"));
    expect(container.querySelector("textarea")).toBeNull();
  });

  it("keeps one editor open per list and gives it the row's height", async () => {
    await act(async () =>
      root.render(
        <PropertyList title="Details">
          <TextProperty label="First" value="a" onSave={vi.fn()} />
          <TextProperty label="Second" value="b" onSave={vi.fn()} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () => user.click(container.querySelector("button[aria-label='First: a']")!));
    expect(container.querySelectorAll("input")).toHaveLength(1);
    expect(container.querySelector("form")?.className).toContain("h-8");
    await act(async () => user.click(container.querySelector("button[aria-label='Second: b']")!));
    expect(container.querySelectorAll("input")).toHaveLength(1);
    expect(container.querySelector("button[aria-label='First: a']")).not.toBeNull();
  });

  it("shows a locked value as plain text", async () => {
    await act(async () =>
      root.render(
        <PropertyList title="Details">
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={vi.fn()} disabled />
          <Property label="Badge">B-1</Property>
        </PropertyList>,
      ),
    );
    expect(container.querySelector("button[aria-label^='Shirt']")).toBeNull();
    expect(container.querySelector("dl")?.textContent).toBe("ShirtSBadgeB-1");
  });

  it("keeps a row's state when a row appears above it", async () => {
    const render = (badge: boolean) =>
      act(async () =>
        root.render(
          <PropertyList title="Details">
            {badge && <Property label="Badge">B-1</Property>}
            <Property label="Note">
              <input />
            </Property>
          </PropertyList>,
        ),
      );
    await render(false);
    const input = container.querySelector("input");
    await render(true);
    expect(container.querySelector("input")).toBe(input);
  });
});
