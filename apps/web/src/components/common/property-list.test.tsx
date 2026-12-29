import { fireEvent } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setEventTimeZone } from "@/lib/event-time";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";
import {
  DateProperty,
  Property,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "./property-list";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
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
  const dom = setupReactRoot();

  beforeEach(() => {
    stubRadixPointerMethods();
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("saves a pick at once and offers Undo with the previous value", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Shirt: S']")!),
    );
    const medium = [...document.querySelectorAll('[role="option"]')].find(
      (option) => option.textContent === "M",
    ) as HTMLElement;
    await act(async () => user.click(medium));
    expect(onSave).toHaveBeenCalledWith("M");
    const [, options] = vi.mocked(toast.success).mock.calls[0];
    (options as { undo: () => void }).undo();
    expect(onSave).toHaveBeenLastCalledWith("S");
  });

  it("takes its text size and row height from the parent when compact", async () => {
    await act(async () =>
      dom.root.render(
        <PropertyList title="Talk" compact fold={false}>
          <Property label="Room">Main hall</Property>
        </PropertyList>,
      ),
    );
    for (const cell of dom.container.querySelectorAll("dt, dd"))
      expect(cell.className).not.toMatch(/text-(sm|meta)|min-h-8/);
    expect(dom.container.querySelector("dd")?.textContent).toBe("Main hall");
  });

  it("closes an open text editor when a select opens in the same list", async () => {
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="Notes" value="first" onSave={vi.fn()} />
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={vi.fn()} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Notes: first']")!),
    );
    expect(dom.container.querySelector("input")).not.toBeNull();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Shirt: S']")!),
    );
    expect(dom.container.querySelector("form")).toBeNull();
  });

  it("reports a failed save and keeps the value", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("nope"));
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="DNI" value="1" onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () => user.click(dom.container.querySelector("button[aria-label='DNI: 1']")!));
    const input = document.querySelector("input") as HTMLInputElement;
    await act(async () => user.clear(input));
    await act(async () => user.type(input, "2{Enter}"));
    expect(onSave).toHaveBeenCalledWith("2");
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(input.value).toBe("2");
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("refuses a blank required value without calling it saved", async () => {
    const onSave = vi.fn();
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="Name" value="a" required onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () => user.click(dom.container.querySelector("button[aria-label='Name: a']")!));
    const input = dom.container.querySelector("input")!;
    await act(async () => user.clear(input));
    await act(async () => user.type(input, " {Enter}"));
    expect(onSave).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(dom.container.querySelector("[role='alert']")?.textContent).toBe("fieldRequired");
    expect(document.activeElement).toBe(input);
  });

  it("keeps the text being typed when the value becomes locked", async () => {
    const render = (disabled: boolean) =>
      act(async () =>
        dom.root.render(
          <PropertyList title="Details">
            <TextProperty label="Name" value="a" disabled={disabled} onSave={vi.fn()} />
          </PropertyList>,
        ),
      );
    await render(false);
    const user = userEvent.setup();
    await act(async () => user.click(dom.container.querySelector("button[aria-label='Name: a']")!));
    await act(async () => user.type(dom.container.querySelector("input")!, "bc"));
    await render(true);
    expect(dom.container.querySelector("input")?.value).toBe("abc");
    await act(async () => user.keyboard("{Escape}"));
    expect(dom.container.querySelector("dl")?.textContent).toBe("Namea");
  });

  it("saves multiline text only with the save action and cancels with Escape", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="Notes" value="first" multiline onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Notes: first']")!),
    );
    const input = dom.container.querySelector("textarea")!;
    await act(async () => user.type(input, "{Enter}second"));
    expect(onSave).not.toHaveBeenCalled();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='cancelEditing']")!),
    );
    expect(dom.container.querySelector("textarea")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Notes: first']")!),
    );
    await act(async () => user.type(dom.container.querySelector("textarea")!, "{Enter}second"));
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='saveChanges']")!),
    );
    expect(onSave).toHaveBeenCalledWith("first\nsecond");
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Notes: first']")!),
    );
    await act(async () => user.keyboard("{Escape}"));
    expect(dom.container.querySelector("textarea")).toBeNull();
  });

  it("saves a date as the instant it is at the event, and undoes to the exact one", async () => {
    setEventTimeZone("Europe/Madrid");
    const onSave = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () =>
      dom.root.render(
        <PropertyList title="Publication">
          <DateProperty label="Publish" value="2026-07-20T07:30:00.000Z" onSave={onSave} />
        </PropertyList>,
      ),
    );
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label^='Publish: ']")!),
    );
    const time = dom.container.querySelector<HTMLInputElement>('input[data-part="time"]')!;
    expect(time.value).toBe("09:30");
    await act(async () => fireEvent.input(time, { target: { value: "10:15" } }));
    await act(async () => user.type(time, "{Enter}"));
    expect(onSave).toHaveBeenLastCalledWith("2026-07-20T08:15:00.000Z");
    const [, options] = vi.mocked(toast.success).mock.calls[0];
    (options as { undo: () => void }).undo();
    expect(onSave).toHaveBeenLastCalledWith("2026-07-20T07:30:00.000Z");
    setEventTimeZone(null);
  });

  it("keeps one editor open per list", async () => {
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="First" value="a" onSave={vi.fn()} />
          <TextProperty label="Second" value="b" onSave={vi.fn()} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='First: a']")!),
    );
    expect(dom.container.querySelectorAll("input")).toHaveLength(1);
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Second: b']")!),
    );
    expect(dom.container.querySelectorAll("input")).toHaveLength(1);
    expect(dom.container.querySelector("button[aria-label='First: a']")).not.toBeNull();
  });

  it("explains a blank required value instead of reporting a save", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="First" value="a" required onSave={onSave} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='First: a']")!),
    );
    const input = dom.container.querySelector("input")!;
    await act(async () => user.clear(input));
    await act(async () => user.type(input, "{Enter}"));
    expect(onSave).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const error = document.getElementById(input.getAttribute("aria-describedby")!);
    expect(error?.textContent).toBe("fieldRequired");
    expect(document.activeElement).toBe(input);
  });

  it("keeps a changed draft open, unsaved, when another editor opens", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="First" value="a" onSave={onSave} />
          <TextProperty label="Second" value="b" onSave={vi.fn()} />
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={vi.fn()} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='First: a']")!),
    );
    await act(async () => user.type(dom.container.querySelector("input")!, "x"));
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Second: b']")!),
    );
    const drafts = () => [...dom.container.querySelectorAll("input")].map((input) => input.value);
    expect(drafts()).toEqual(["ax", "b"]);
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Shirt: S']")!),
    );
    expect(drafts()).toEqual(["ax"]);
    expect(dom.container.querySelector("button[aria-label='saveChanges']")).not.toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("leaves the next editor open and focused when an earlier save finishes", async () => {
    let finish = () => {};
    const onSave = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <TextProperty label="First" value="a" onSave={onSave} />
          <TextProperty label="Second" value="b" onSave={vi.fn()} />
        </PropertyList>,
      ),
    );
    const user = userEvent.setup();
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='First: a']")!),
    );
    await act(async () => user.type(dom.container.querySelector("input")!, "x{Enter}"));
    await act(async () =>
      user.click(dom.container.querySelector("button[aria-label='Second: b']")!),
    );
    await act(async () => finish());
    expect(dom.container.querySelectorAll("input")).toHaveLength(1);
    const input = dom.container.querySelector("input");
    expect(input?.value).toBe("b");
    expect(document.activeElement).toBe(input);
  });

  it("shows a value its options do not list", async () => {
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <SelectProperty label="Shirt" value="XXL" options={sizes} onSave={vi.fn()} />
        </PropertyList>,
      ),
    );
    expect(dom.container.querySelector("button[aria-label='Shirt: XXL']")?.textContent).toBe("XXL");
  });

  it("shows a locked value as plain text", async () => {
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <SelectProperty label="Shirt" value="S" options={sizes} onSave={vi.fn()} disabled />
          <Property label="Badge">B-1</Property>
        </PropertyList>,
      ),
    );
    expect(dom.container.querySelector("button[aria-label^='Shirt']")).toBeNull();
    expect(dom.container.querySelector("dl")?.textContent).toBe("ShirtSBadgeB-1");
  });

  it("says a read-only value is missing, but not while it loads", async () => {
    await act(async () =>
      dom.root.render(
        <PropertyList title="Details">
          <Property label="Badge">{null}</Property>
          <Property label="Diet">{undefined}</Property>
        </PropertyList>,
      ),
    );
    expect(dom.container.querySelector("dl")?.textContent).toBe("BadgenotSetDiet");
  });

  it("keeps a row's state when a row appears above it", async () => {
    const render = (badge: boolean) =>
      act(async () =>
        dom.root.render(
          <PropertyList title="Details">
            {badge && <Property label="Badge">B-1</Property>}
            <Property label="Note">
              <input />
            </Property>
          </PropertyList>,
        ),
      );
    await render(false);
    const input = dom.container.querySelector("input");
    await render(true);
    expect(dom.container.querySelector("input")).toBe(input);
  });
});
