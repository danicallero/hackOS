import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineTextCell } from "./editable-cells";
import { editableTableCellProps } from "./editable-table-grid";
import { InlineTextForm, inlineEditorTriggerId } from "./inline-text-form";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn() } }));

let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  // The slow-machine order: the frame arrives before React has rendered the result.
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
  vi.unstubAllGlobals();
});

function NoteRow({ save }: { save: () => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        id={inlineEditorTriggerId("note")}
        disabled={busy}
        onClick={() => setEditing(true)}
      >
        edit
      </button>
      {editing && (
        <InlineTextForm
          id="note"
          label="note"
          value={null}
          onSave={async () => {
            setBusy(true);
            const saved = await save();
            setBusy(false);
            return saved;
          }}
          onClose={() => setEditing(false)}
        />
      )}
    </>
  );
}

const later = (result: boolean) => () =>
  new Promise<boolean>((resolve) => setTimeout(() => resolve(result), 5));

describe("focus after an inline edit", () => {
  it("goes back to a control that was disabled while saving", async () => {
    await act(async () => root.render(<NoteRow save={later(true)} />));
    const trigger = node.querySelector("button")!;
    const user = userEvent.setup();
    await user.click(trigger);
    await user.keyboard("Hi{Enter}");
    await vi.waitFor(() => expect(node.querySelector("input")).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("goes back to the field when saving fails", async () => {
    let finish: (saved: boolean) => void = () => {};
    const save = () => new Promise<boolean>((resolve) => (finish = resolve));
    await act(async () => root.render(<NoteRow save={save} />));
    const user = userEvent.setup();
    await act(async () => user.click(node.querySelector("button")!));
    await act(async () => user.keyboard("Hi{Enter}"));
    const field = node.querySelector("input")!;
    expect(field.disabled).toBe(true);
    // Browsers drop the focus of a control that becomes disabled; jsdom keeps it.
    field.blur();
    await act(async () => finish(false));
    expect(field.disabled).toBe(false);
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("Hi");
  });

  it.each(["{Enter}", "{Escape}"])("stays in the table cell after %s", async (key) => {
    await act(async () =>
      root.render(
        <div {...editableTableCellProps("demo", "1", "name")}>
          <InlineTextCell
            grid="demo"
            value="Ana"
            fieldLabel="name"
            errorMessage="error"
            errorTitle="error"
            onSave={later(true)}
          />
        </div>,
      ),
    );
    const user = userEvent.setup();
    await user.click(node.querySelector("button")!);
    await user.keyboard(key);
    await vi.waitFor(() => expect(node.querySelector("input")).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(node.querySelector("button")));
  });
});
