import type { Question } from "@hackos/shared/questions";
import { getAllByRole, getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JudgingForm } from "@/lib/judging-form";
import { JudgingFormEditor } from "./judging-form-editor";

vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "en" };
  return { useLocale: () => value };
});
window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const score = (key: string, patch: object = {}) =>
  ({
    key,
    kind: "scale",
    label: { en: key, es: "", gl: "" },
    min: 0,
    max: 10,
    required: true,
    ...patch,
  }) as Question;

let container: HTMLDivElement;
let root: Root;
let form: JudgingForm;
const user = userEvent.setup();
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function Editor({ initial, started }: { initial: JudgingForm; started?: boolean }) {
  const [value, setValue] = useState(initial);
  form = value;
  return <JudgingFormEditor value={value} onChange={setValue} started={started} />;
}
const show = (questions: Question[], started = false) =>
  act(async () =>
    root.render(<Editor initial={{ questions, scoring: "each_judge" }} started={started} />),
  );
const radio = (name: string) =>
  getByRole<HTMLInputElement>(container, "radio", { name: new RegExp(`^${name}`) });
const choose = (name: string) => act(async () => user.click(radio(name)));
const box = (name: string) => getByRole<HTMLInputElement>(container, "textbox", { name });
const type = (name: string, text: string) =>
  act(async () => {
    await user.clear(box(name));
    await user.type(box(name), text);
  });
const weights = () =>
  form.questions.map((question) => ("weight" in question ? question.weight : 0));

describe("the judging form editor (H44)", () => {
  it("starts from notes and keeps the criteria when another kind is tried", async () => {
    await show([]);
    expect(radio("judgingFormNotes").checked).toBe(true);
    await choose("judgingFormSheet");
    expect(form.questions).toHaveLength(1);
    await choose("judgingFormNotes");
    expect(form.questions).toEqual([]);
    await choose("judgingFormSheet");
    expect(form.questions).toHaveLength(1);
    await choose("judgingFormQueue");
    expect(form.scoring).toBe("none");
    expect(queryByRole(container, "radio", { name: /^judgingWhoEach/ })).toBeNull();
    await choose("judgingFormSheet");
    expect(form).toMatchObject({ scoring: "each_judge", questions: [{ kind: "scale" }] });
  });

  it("splits the weights evenly and warns when they stop adding up to 100", async () => {
    await show([score("a"), score("b"), score("c")]);
    await choose("judgingFormWeighted");
    expect(weights()).toEqual([34, 33, 33]);
    expect(container.textContent).not.toContain("weightsNotHundred");
    await type("criterionWeight, a", "50");
    expect(weights()).toEqual([50, 33, 33]);
    expect(container.textContent).toContain("weightsNotHundred");
    await choose("judgingFormSheet");
    expect(weights()).toEqual([undefined, undefined, undefined]);
  });

  it("stays on the weighted score while a weight is being replaced", async () => {
    await show([score("a", { weight: 100 })]);
    await type("criterionWeight, a", "80");
    expect(radio("judgingFormWeighted").checked).toBe(true);
    expect(weights()).toEqual([80]);
  });

  it("takes any range and gives new criteria a key of their own", async () => {
    await show([score("criterion_2"), score("b")]);
    await type("maximumLabel, b", "250");
    expect(form.questions[1]).toMatchObject({ kind: "scale", min: 0, max: 250 });
    await act(async () => user.clear(box("maximumLabel, b")));
    expect(form.questions[1]).toMatchObject({ kind: "integer", min: 0, max: undefined });
    await act(async () => user.click(getByRole(container, "button", { name: "addCriterion" })));
    const keys = form.questions.map((question) => question.key);
    expect(new Set(keys).size).toBe(3);
    expect(container.textContent).not.toContain("criterion_");
  });

  it("lets only the weights and who scores change once teams are evaluated", async () => {
    await show([score("a", { weight: 60 }), score("b", { weight: 40 })], true);
    expect(container.textContent).toContain("judgingFormStarted");
    expect(
      getAllByRole<HTMLInputElement>(container, "textbox").filter((field) => !field.disabled),
    ).toHaveLength(2);
    expect(radio("judgingFormNotes").disabled).toBe(true);
    expect(queryByRole(container, "button", { name: "addCriterion" })).toBeNull();
    await type("criterionWeight, a", "70");
    await choose("judgingWhoOne");
    expect(form.scoring).toBe("room_scorer");
    expect(weights()).toEqual([70, 40]);
  });

  it("keeps an option's saved value when it is renamed or another is removed", async () => {
    const option = (value: string) => ({ value, label: { en: value, es: "", gl: "" } });
    await show([
      {
        key: "track",
        kind: "single_choice",
        label: { en: "Track", es: "", gl: "" },
        options: [option("first"), option("second")],
        required: true,
      },
    ]);
    await act(async () =>
      user.click(getByRole(container, "button", { name: "criterionSettings" })),
    );
    await act(async () =>
      user.click(getAllByRole(container, "button", { name: "removeOptionAria" })[0]),
    );
    await type("optionApplicantLabel 1", "Renamed");
    expect(form.questions[0]).toMatchObject({
      options: [{ value: "second", label: { en: "Renamed" } }],
    });
  });
});
