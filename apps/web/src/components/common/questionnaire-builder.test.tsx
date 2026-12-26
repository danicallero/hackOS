import type { Question } from "@hackos/shared/questions";
import {
  fireEvent,
  getAllByRole,
  getByDisplayValue,
  getByRole,
  getByText,
} from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { JudgingPanelBuilder } from "@/components/forms/questionnaire-builder";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));
window.matchMedia = (() => ({
  matches: false,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia;

it("adds criteria as required and leaves the existing ones alone (H44)", async () => {
  const label = { en: "Impact", es: "Impacto", gl: "Impacto" };
  const existing: Question = {
    key: "impact",
    kind: "scale",
    label,
    min: 0,
    max: 10,
    required: false,
  };
  const onChange = vi.fn();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(<JudgingPanelBuilder value={[existing]} onChange={onChange} />),
  );
  await act(async () =>
    fireEvent.keyDown(getByRole(container, "button", { name: "addField" }), { key: "Enter" }),
  );
  await act(async () => fireEvent.click(getByText(document.body, "fieldKindMultiselect")));
  expect(onChange).toHaveBeenCalledWith([
    existing,
    expect.objectContaining({ kind: "multi_choice", required: true }),
  ]);
  act(() => root.unmount());
  container.remove();
});

it("opens multilingual content in a language containing text (H44)", async () => {
  const { MultilingualInput } = await import("@/components/common/multilingual-input");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <MultilingualInput
        label="Description"
        value={{ en: "", es: "Texto español", gl: "" }}
        onChange={() => {}}
      />,
    ),
  );
  expect((container.querySelector("input") as HTMLInputElement).value).toBe("Texto español");
  expect(getByText(container, "Description").closest("label")?.control).toBe(
    container.querySelector("input"),
  );
  act(() => root.unmount());
  container.remove();
});

it("summarises a merged criterion without a known type without a stray comma (H46)", async () => {
  // Pre-H44 panels reach the shared-queue merge unvalidated, so a criterion may lack a kind.
  const legacy = {
    key: "impact",
    label: { en: "Impact", es: "Impacto", gl: "Impacto" },
    required: true,
  } as unknown as Question;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<JudgingPanelBuilder value={[legacy]} onChange={vi.fn()} />));
  expect(getByText(container, "required").textContent).toBe("required");
  act(() => root.unmount());
  container.remove();
});

it("keeps an option's value and translations when the one above is removed or it is renamed (H44)", async () => {
  const option = (value: string) => ({ value, label: { en: value, es: `${value}-es`, gl: "" } });
  const initial: Question = {
    key: "track",
    kind: "single_choice",
    label: { en: "Track", es: "", gl: "" },
    options: [option("first"), option("second")],
    required: true,
  };
  function Controlled() {
    const [value, setValue] = useState<Question[]>([initial]);
    return <JudgingPanelBuilder value={value} onChange={setValue} />;
  }
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const user = userEvent.setup();
  await act(async () => root.render(<Controlled />));
  await act(async () => user.click(getByText(container, "Track")));
  await act(async () =>
    user.click(getAllByRole(container, "button", { name: "removeOptionAria" })[0] as HTMLElement),
  );
  await act(async () =>
    user.click(getByRole(container, "button", { name: "optionTranslationsAndValues" })),
  );
  expect(getByDisplayValue(container, "second-es")).toBeTruthy();
  const name = getByRole(container, "textbox", { name: "optionApplicantLabel 1" });
  await act(async () => fireEvent.change(name, { target: { value: "Renamed" } }));
  // Saved scores point at the value.
  expect(getByDisplayValue(container, "second")).toBeTruthy();
  act(() => root.unmount());
  container.remove();
});
