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
vi.mock("@/lib/datetime", () => ({
  formatEventDate: (value: string, _language: string, preset: string) =>
    preset === "weekdayDayMonthLong" ? value.slice(0, 10) : "date",
}));
vi.mock("@/components/common/contextual-error", () => ({
  ContextualError: ({ message }: { message: string }) => <div role="alert">{message}</div>,
}));
vi.mock("@/components/common/contextual-save-bar", () => ({
  ContextualSaveBar: ({ dirty, onDiscard }: { dirty: boolean; onDiscard: () => void }) =>
    dirty ? (
      <div>
        <button type="button" onClick={onDiscard}>
          discard
        </button>
        <button type="submit" data-submit>
          save
        </button>
      </div>
    ) : null,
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
  it("lets items be skipped and sends only what changed", async () => {
    const save = render([item({ activityId: 1 }), item({ activityId: 2, name: "Dinner" })]);
    click(radio("Dinner", "rsvpUnsure"));
    await act(async () => submit().click());
    expect(save).toHaveBeenCalledTimes(1);
    const draft = save.mock.calls[0][1];
    expect(draft[1].answer).toBeNull();
    expect(draft[2].answer).toBe("unsure");
  });

  it("keeps the description closed until asked, then renders its Markdown (H48)", () => {
    render([item({ description: "# Refuel\n\n- Have your **badge** ready" })]);
    expect(container.textContent).not.toContain("Refuel");
    const toggle = container.querySelector("[aria-expanded=false]") as HTMLElement;
    click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector("h1")?.textContent).toBe("Refuel");
    expect(container.querySelector("li li strong")?.textContent).toBe("badge");
    expect(container.textContent).not.toMatch(/[#*]/);
  });

  it("always offers unsure and never requires an answer", () => {
    render([item({})]);
    const labels = [...container.querySelectorAll("[role=radio]")].map((b) => b.textContent);
    expect(labels).toEqual(["rsvpYes", "rsvpNo", "rsvpUnsure"]);
    click(radio("Lunch", "rsvpUnsure"));
    expect(submit().disabled).toBe(false);
  });

  it("offers Save only once something changed, and Discard restores the stored answers", () => {
    render([item({ answer: "yes" })]);
    expect(submit()).toBeNull();
    click(radio("Lunch", "rsvpNo"));
    expect(radio("Lunch", "rsvpNo").getAttribute("aria-checked")).toBe("true");
    const discard = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "discard",
    );
    click(discard as HTMLButtonElement);
    expect(radio("Lunch", "rsvpYes").getAttribute("aria-checked")).toBe("true");
    expect(submit()).toBeNull();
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

    beforeEach(() => {
      save.mockClear();
      onSaved.mockClear();
    });

    it("continues only once every open activity has an answer, then saves", async () => {
      show([item({ activityId: 1 }), item({ activityId: 2, name: "Opening", locked: true })]);
      await press("continue");
      expect(container.textContent).toContain("rsvpUnanswered");
      expect(save).not.toHaveBeenCalled();
      expect(onSaved).not.toHaveBeenCalled();
      expect(button("rsvpMarkRestUnsure")).toBeUndefined();

      click(radio("Lunch", "rsvpUnsure"));
      await press("continue");
      expect(save).toHaveBeenCalledOnce();
      expect(onSaved).toHaveBeenCalledOnce();

      // Reopened with every answer stored: nothing to write, just move on.
      show([item({ answer: "yes" })]);
      await press("continue");
      expect(save).toHaveBeenCalledOnce();
      expect(onSaved).toHaveBeenCalledTimes(2);
    });

    it("marks the first unanswered activity when the step is left through a marker", async () => {
      show([item({ activityId: 1 }), item({ activityId: 2, name: "Dinner" })]);
      click(radio("Dinner", "rsvpNo"));
      await act(async () => container.querySelector("form")?.requestSubmit());
      expect(container.querySelectorAll("[role=alert]")).toHaveLength(1);
      expect(document.activeElement).toBe(radio("Lunch", "rsvpYes"));
      expect(save).not.toHaveBeenCalled();
    });

    it("shows where each activity is, when answers close, grouped by day", () => {
      show([
        item({ activityId: 1, location: "Dining hall" }),
        item({ activityId: 2, name: "Dinner", date: "2027-02-27T19:00:00Z" }),
      ]);
      expect(container.querySelectorAll("section h3")).toHaveLength(2);
      expect(container.textContent).toContain("Dining hall");
      expect(container.textContent).toContain("rsvpAnswerBy");
    });
  });

  it("makes a locked item read-only", () => {
    render([item({ locked: true, answer: "no" })]);
    for (const button of container.querySelectorAll<HTMLButtonElement>("[role=radio]")) {
      expect(button.disabled).toBe(true);
    }
    expect(submit()).toBeNull();
    expect(container.textContent).toContain("rsvpClosed");
  });
});
