import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnsavedChangesContext } from "@/hooks/use-unsaved-changes-guard";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";
import { InlineSelectCell, InlineTextCell } from "./editable-cells";
import {
  editableTableCellProps,
  editableTableEditingNavigationDirection,
} from "./editable-table-grid";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(() => "saved-toast"), error: vi.fn(), dismiss: vi.fn() },
}));

class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", StubResizeObserver);

const dom = setupReactRoot();
const saves = vi.fn<(row: string, next: string) => Promise<boolean | undefined>>();
const register = vi.fn((): (() => void) => () => {});

type Extra = Partial<React.ComponentProps<typeof InlineTextCell>>;

function Table({ extra }: { extra: Extra }) {
  const [names, setNames] = useState<Record<string, string>>({ a: "Ana", b: "Bea" });
  const [size, setSize] = useState<string | null>("S");
  const cell = { grid: "demo", errorMessage: "failed" };
  return (
    <UnsavedChangesContext.Provider
      value={{ register, confirm: async () => false, navigate: () => {} }}
    >
      {Object.keys(names).map((row) => (
        <div key={row} {...editableTableCellProps("demo", row, "name")}>
          <InlineTextCell
            {...cell}
            fieldLabel="Name"
            required
            value={names[row]}
            onSave={async (next) => {
              const saved = await saves(row, next);
              if (saved !== false) setNames((current) => ({ ...current, [row]: next }));
              return saved;
            }}
            {...extra}
          />
        </div>
      ))}
      <div {...editableTableCellProps("demo", "b", "size")}>
        <InlineSelectCell
          {...cell}
          fieldLabel="Size"
          value={size}
          options={["S", "M"]}
          labelForOption={(option) => option}
          onSave={async (next) => {
            setSize(next);
            return true;
          }}
        />
      </div>
    </UnsavedChangesContext.Provider>
  );
}

const user = userEvent.setup();
const press = (keys: string) => act(async () => user.keyboard(keys));
const button = (value: string) =>
  dom.container.querySelector<HTMLButtonElement>(`[aria-label="editScheduleFieldAria: ${value}"]`)!;
const control = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const field = () => dom.container.querySelector<HTMLInputElement>("input, textarea")!;
const errorOf = (input: HTMLElement) =>
  document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent;

async function open(value: string, extra: Extra = {}) {
  await act(async () => dom.root.render(<Table extra={extra} />));
  await act(async () => user.click(button(value)));
}

beforeEach(() => {
  vi.clearAllMocks();
  stubRadixPointerMethods();
  saves.mockResolvedValue(true);
});

describe.each([false, true])("InlineTextCell, multiline %s (H46, H59)", (multiline) => {
  it("keeps a blank required value open with its reason, and saves nothing", async () => {
    await open("Ana", { multiline });
    await act(async () => user.clear(field()));
    await press("{Enter}");
    expect(saves).not.toHaveBeenCalled();
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(errorOf(field())).toBe("fieldRequired");
    expect(document.activeElement).toBe(field());
    await press("B");
    expect(field().hasAttribute("aria-invalid")).toBe(false);
    await press("{Escape}");
    expect(document.activeElement).toBe(button("Ana"));
  });

  it("does not take the focus back when the pointer leaves an invalid value", async () => {
    await open("Ana", { multiline });
    await act(async () => user.clear(field()));
    await act(async () => user.click(document.body));
    expect(field().hasAttribute("aria-invalid")).toBe(false);
    expect(document.activeElement).not.toBe(field());
  });

  it("never saves on leaving: the draft stays with its Save and Cancel", async () => {
    await open("Ana", { multiline });
    await press("!");
    await act(async () => user.click(document.body));
    expect(saves).not.toHaveBeenCalled();
    expect(field().value).toBe("Ana!");
    await act(async () => control("cancelEditing").click());
    expect(saves).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Ana")));
  });

  it("saves from the button under the cell", async () => {
    await open("Ana", { multiline });
    await press("!");
    await act(async () => control("saveChanges").click());
    expect(saves).toHaveBeenCalledExactlyOnceWith("a", "Ana!");
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Ana!")));
  });

  it("closes without a save or a message when nothing changed, and keeps the focus", async () => {
    await open("Ana", { multiline });
    await press(" {Enter}");
    await vi.waitFor(() => expect(document.activeElement).toBe(button("Ana")));
    expect(saves).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("opens the text Tab arrives at when nothing changed", async () => {
    await open("Ana", { multiline });
    await press("{Tab}");
    expect(saves).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(field()?.value).toBe("Bea"));
    expect(document.activeElement).toBe(field());
  });
});

it("undoes one cell without touching what was saved later elsewhere", async () => {
  await open("Ana");
  await press("!{Enter}");
  await act(async () => user.click(button("Bea")));
  await press("?{Enter}");
  expect(toast.dismiss).toHaveBeenCalledWith("saved-toast");
  const [message, options] = vi.mocked(toast.success).mock.calls[0];
  expect(message).toBe("propertySaved");
  await act(async () => options?.undo?.());
  expect(saves).toHaveBeenLastCalledWith("a", "Ana");
  expect(button("Ana")).not.toBeNull();
  expect(button("Bea?")).not.toBeNull();
});

it("keeps a failed draft open, says why at the cell, and asks before leaving the page", async () => {
  saves.mockRejectedValue(new Error("offline"));
  await open("Ana");
  expect(register).not.toHaveBeenCalled();
  await press("!{Enter}");
  expect(errorOf(field())).toBe("failed");
  expect(toast.error).not.toHaveBeenCalled();
  expect(field().value).toBe("Ana!");
  await vi.waitFor(() => expect(document.activeElement).toBe(field()));
  expect(register).toHaveBeenCalled();
});

it("leaves the page without asking while a first save is on its way, and asks on a retry", async () => {
  const unregister = vi.fn();
  register.mockReturnValue(unregister);
  let finish: (saved: boolean) => void = () => {};
  saves.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  await open("Ana");
  await press("!{Enter}");
  expect(unregister).toHaveBeenCalledTimes(register.mock.calls.length);
  await act(async () => finish(false));
  await act(async () => user.click(field()));
  await press("{Enter}");
  expect(saves).toHaveBeenCalledTimes(2);
  expect(unregister.mock.calls.length).toBeLessThan(register.mock.calls.length);
  await act(async () => finish(true));
  expect(unregister).toHaveBeenCalledTimes(register.mock.calls.length);
});

it("shows a reason that comes back from the save at the field", async () => {
  await open("Ana", { onSave: async () => ({ error: "too long" }) });
  await press("!{Enter}");
  expect(errorOf(field())).toBe("too long");
  expect(toast.error).not.toHaveBeenCalled();
});

it("never reads its placeholder as the value", async () => {
  await act(async () => dom.root.render(<Table extra={{ value: "", placeholder: "Location" }} />));
  expect(button("notSet").textContent).toBe("Location");
});

it("reaches a choice without opening it, and opens it on typing", async () => {
  await open("Bea");
  await press("{Tab}");
  const choice = dom.container.querySelector<HTMLElement>('[role="combobox"]')!;
  await vi.waitFor(() => expect(document.activeElement).toBe(choice));
  expect(choice.getAttribute("aria-expanded")).toBe("false");
  await press("{ArrowDown}");
  expect(choice.getAttribute("aria-expanded")).toBe("false");
  await press("m");
  expect(choice.getAttribute("aria-expanded")).toBe("true");
  expect(choice.textContent).toContain("S");
});

it("leaves the horizontal arrows to the caret while a cell is being edited (H59)", () => {
  const read = editableTableEditingNavigationDirection;
  expect(read({ key: "ArrowLeft" })).toBeNull();
  expect(read({ key: "ArrowRight" })).toBeNull();
  expect(read({ key: "a" })).toBeNull();
  expect(read({ key: "ArrowUp" })).toBe("previousInColumn");
  expect(read({ key: "ArrowDown" })).toBe("nextInColumn");
  expect(read({ key: "Tab" })).toBe("next");
  expect(read({ key: "Tab", shiftKey: true })).toBe("previous");
});
