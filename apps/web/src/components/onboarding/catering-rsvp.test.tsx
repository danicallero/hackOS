import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RsvpItem } from "@/lib/rsvp";
import { CateringRsvpForm } from "./catering-rsvp";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/datetime", () => ({ formatEventDate: () => "date" }));
vi.mock("@/components/common/contextual-error", () => ({
  ContextualError: ({ message }: { message: string }) => <div role="alert">{message}</div>,
}));
vi.mock("@/components/common/form-actions", () => ({
  FormActions: ({
    disabled,
    secondaryActions,
  }: {
    disabled?: boolean;
    secondaryActions?: React.ReactNode;
  }) => (
    <div>
      {secondaryActions}
      <button type="submit" data-submit disabled={disabled}>
        save
      </button>
    </div>
  ),
}));
vi.mock("@/components/common/section-card", () => ({
  SectionCard: ({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) => (
    <div>
      {children}
      {footer}
    </div>
  ),
}));

function item(overrides: Partial<RsvpItem>): RsvpItem {
  return {
    activityId: 1,
    name: "Lunch",
    description: null,
    date: "2026-10-20T12:00:00.000Z",
    closesAt: "2026-10-19T12:00:00.000Z",
    location: null,
    answer: null,
    locked: false,
    isMeal: true,
    ...overrides,
  };
}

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

function radio(group: string, label: string): HTMLButtonElement {
  const g = container.querySelector(`[role=radiogroup][aria-label="${group}"]`);
  const found = [...(g?.querySelectorAll<HTMLButtonElement>("[role=radio]") ?? [])].find(
    (b) => b.textContent === label,
  );
  if (!found) throw new Error(`no ${label} in ${group}`);
  return found;
}
const click = (el: Element) =>
  act(() => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const submit = () =>
  container.querySelector<HTMLButtonElement>("[data-submit]") as HTMLButtonElement;

function render(items: RsvpItem[], save = vi.fn().mockResolvedValue(undefined)) {
  act(() => root.render(<CateringRsvpForm items={items} save={save} />));
  return save;
}

describe("CateringRsvpForm", () => {
  it("puts the host's actions beside Save", () => {
    act(() =>
      root.render(
        <CateringRsvpForm
          items={[item({})]}
          save={vi.fn()}
          actions={<button type="button">later</button>}
        />,
      ),
    );
    expect(container.textContent).toContain("later");
  });

  it("lets items be skipped and sends only what changed", async () => {
    const save = render([item({ activityId: 1 }), item({ activityId: 2, name: "Dinner" })]);
    click(radio("Dinner", "rsvpUnsure"));
    await act(async () => submit().click());
    expect(save).toHaveBeenCalledTimes(1);
    const draft = save.mock.calls[0][1];
    expect(draft[1].answer).toBeNull();
    expect(draft[2].answer).toBe("unsure");
  });

  it("always offers unsure and never requires an answer", () => {
    render([item({})]);
    expect(submit().disabled).toBe(false);
    const labels = [...container.querySelectorAll("[role=radio]")].map((b) => b.textContent);
    expect(labels).toEqual(["rsvpYes", "rsvpNo", "rsvpUnsure"]);
    click(radio("Lunch", "rsvpUnsure"));
    expect(submit().disabled).toBe(false);
  });

  describe("in the journey", () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const onSaved = vi.fn();
    const show = (items: RsvpItem[]) =>
      act(() =>
        root.render(
          <CateringRsvpForm
            key={JSON.stringify(items)}
            items={items}
            save={save}
            onSaved={onSaved}
            guided={{ submitLabel: "continue" }}
          />,
        ),
      );
    const button = (label: string) =>
      [...container.querySelectorAll("button")].find((item) => item.textContent === label);
    const press = (label: string) => act(async () => button(label)?.click());
    const checked = (name: string, answer: string) =>
      radio(name, answer).getAttribute("aria-checked");

    beforeEach(() => {
      save.mockClear();
      onSaved.mockClear();
    });

    it("points at the first open activity without an answer, then saves and moves on", async () => {
      show([item({ activityId: 1 }), item({ activityId: 2, name: "Opening", locked: true })]);
      await press("continue");
      expect(container.querySelectorAll("[role=alert]")).toHaveLength(1);
      expect(document.activeElement).toBe(radio("Lunch", "rsvpYes"));
      expect(save).not.toHaveBeenCalled();
      expect(onSaved).not.toHaveBeenCalled();

      click(radio("Lunch", "rsvpUnsure"));
      expect(container.querySelector("[role=alert]")).toBeNull();
      await press("continue");
      expect(save).toHaveBeenCalledOnce();
      expect(onSaved).toHaveBeenCalledOnce();

      // Reopened with every answer stored: nothing to write, just move on.
      show([item({ answer: "yes" })]);
      expect(button("rsvpMarkRestUnsure")).toBeUndefined();
      await press("continue");
      expect(save).toHaveBeenCalledOnce();
      expect(onSaved).toHaveBeenCalledTimes(2);
    });

    it("marks only the unanswered open activities as unsure, and takes it back", async () => {
      show([
        item({ activityId: 1 }),
        item({ activityId: 2, name: "Dinner" }),
        item({ activityId: 3, name: "Opening", locked: true }),
      ]);
      click(radio("Dinner", "rsvpNo"));
      await press("rsvpMarkRestUnsure");
      expect(checked("Lunch", "rsvpUnsure")).toBe("true");
      expect(checked("Dinner", "rsvpNo")).toBe("true");
      expect(checked("Opening", "rsvpUnsure")).toBe("false");

      await press("undo");
      expect(checked("Lunch", "rsvpUnsure")).toBe("false");
      expect(checked("Dinner", "rsvpNo")).toBe("true");

      await press("rsvpMarkRestUnsure");
      await press("continue");
      const draft = save.mock.calls[0][1];
      expect([draft[1].answer, draft[2].answer, draft[3].answer]).toEqual(["unsure", "no", null]);
    });
  });

  it("makes a locked item read-only", () => {
    render([item({ locked: true, answer: "no" })]);
    for (const button of container.querySelectorAll<HTMLButtonElement>("[role=radio]")) {
      expect(button.disabled).toBe(true);
    }
    expect(submit().disabled).toBe(false);
    expect(container.textContent).toContain("rsvpClosed");
  });
});
