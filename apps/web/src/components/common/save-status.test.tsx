import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveState } from "@/lib/save-state";
import { DraftSubmitBar } from "./draft-submit-bar";
import { FormActions } from "./form-actions";
import { SaveStatus } from "./save-status";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
const region = () => container.querySelector('[role="status"]') as HTMLElement;
const show = (state: SaveState, key = "record") =>
  act(() => root.render(<SaveStatus key={key} state={state} />));

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("SaveStatus (H12, H20, H36)", () => {
  it("shows nothing for untouched data but keeps the live region mounted", () => {
    show("saved");
    expect(region().childElementCount).toBe(0);
    expect(region().getAttribute("aria-live")).toBe("polite");
  });

  it("keeps its line height while empty so the first change does not move the page", () => {
    show("saved");
    expect(region().classList.contains("min-h-4")).toBe(true);
  });

  it("announces every state from the first change in the same region", () => {
    show("saved");
    const mounted = region();
    for (const [state, label] of [
      ["unsaved", "unsavedChanges"],
      ["saving", "saveStateSaving"],
      ["saved", "saved"],
      ["unsaved", "unsavedChanges"],
      ["error", "saveStateError"],
    ] as const) {
      show(state);
      expect(region()).toBe(mounted);
      expect(mounted.textContent).toBe(label);
    }
  });

  it("does not claim a save when an edit is undone or its save failed", () => {
    show("saved");
    show("unsaved");
    show("saved");
    expect(region().textContent).toBe("");
    show("saving");
    show("error");
    show("saved");
    expect(region().textContent).toBe("");
  });

  it("keeps the confirmation while a form settles after its request", () => {
    show("saving");
    show("unsaved");
    show("saved");
    expect(region().textContent).toBe("saved");
  });

  it("starts empty again for another record", () => {
    show("saving");
    show("saved");
    show("saved", "next record");
    expect(region().textContent).toBe("");
  });

  it("confirms a FormActions save driven only by its pending flag", () => {
    const render = (pending: boolean) =>
      act(() => root.render(<FormActions pending={pending} state="saved" />));
    render(false);
    expect(region().textContent).toBe("");
    render(true);
    expect(region().textContent).toBe("saveStateSaving");
    render(false);
    expect(region().textContent).toBe("saved");
  });
});

describe("buttons at the end of a page form (H12, H20, H55)", () => {
  const order = () =>
    [...container.querySelectorAll('button, [role="status"]')].map((node) => node.textContent);

  it("puts Save first, then the other actions and the save state", () => {
    act(() =>
      root.render(
        <FormActions
          pending={false}
          state="unsaved"
          secondaryActions={<button type="button">cancel</button>}
        />,
      ),
    );
    expect(order()).toEqual(["saveChanges", "cancel", "unsavedChanges"]);
  });

  it("puts Submit before Save draft, and Save draft first where nothing can be submitted", () => {
    const render = (onSubmit?: () => void) =>
      act(() =>
        root.render(
          <DraftSubmitBar
            saveState="unsaved"
            saving={false}
            submitting={false}
            disabled={false}
            canSubmit
            progress={{ done: 1, total: 2 }}
            submitLabel="submit"
            onSave={() => {}}
            onSubmit={onSubmit}
          />,
        ),
      );
    render(() => {});
    expect(order()).toEqual(["submit", "saveDraft", "unsavedChanges"]);
    render();
    expect(order()).toEqual(["saveDraft", "unsavedChanges"]);
  });
});
