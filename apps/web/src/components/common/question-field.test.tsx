import { fireEvent, getAllByRole, getByRole, getByText } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QuestionField } from "./question-field";

const locale = vi.hoisted(() => ({ language: "en" }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: locale.language }),
  getLanguage: () => "en",
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  locale.language = "en";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("gives a score group the question context while preserving native button activation", async () => {
  const onChange = vi.fn();
  act(() =>
    root.render(
      <QuestionField
        question={{
          key: "quality",
          kind: "scale",
          label: { en: "Quality", es: "Quality", gl: "Quality" },
          description: { en: "Score the demo", es: "Score the demo", gl: "Score the demo" },
          min: 0,
          max: 3,
          required: true,
        }}
        value={2}
        disabled={false}
        onChange={onChange}
      />,
    ),
  );
  const groups = host.querySelectorAll('fieldset, [role="group"]');
  const scoreGroup = groups[1] as HTMLElement;
  expect(getByRole(scoreGroup, "button", { name: "2" }).getAttribute("aria-pressed")).toBe("true");
  expect(
    document.getElementById(scoreGroup.getAttribute("aria-labelledby") ?? "")?.textContent,
  ).toContain("Quality");
  expect(
    document.getElementById(scoreGroup.getAttribute("aria-describedby") ?? "")?.textContent,
  ).toBe("Score the demo");
  const user = userEvent.setup();
  getByRole(scoreGroup, "button", { name: "3" }).focus();
  await act(async () => user.keyboard(" "));
  expect(onChange).toHaveBeenCalledWith(3);
});

it("associates required text controls with their description without duplicate ids", () => {
  const question = {
    key: "notes",
    kind: "long_text" as const,
    maxLength: 1000,
    label: { en: "Notes", es: "Notes", gl: "Notes" },
    description: { en: "Explain the result", es: "Explain the result", gl: "Explain the result" },
    required: true,
  };
  act(() =>
    root.render(
      <>
        <QuestionField question={question} value="Draft" disabled={false} onChange={() => {}} />
        <QuestionField question={question} value="Other" disabled={false} onChange={() => {}} />
      </>,
    ),
  );
  const fields = [...host.querySelectorAll("textarea")];
  expect(new Set(fields.map((field) => field.id)).size).toBe(2);
  const field = fields[0];
  expect(
    getAllByRole(host, "textbox", {
      name: /^Notes/,
      description: /^Explain the result/,
    })[0],
  ).toBe(field);
  expect(field.getAttribute("aria-required")).toBe("true");
});

it("names checkbox collections by their question and each option by its own label", () => {
  act(() =>
    root.render(
      <QuestionField
        question={{
          key: "tags",
          kind: "multi_choice",
          required: false,
          label: { en: "Strengths", es: "Strengths", gl: "Strengths" },
          description: {
            en: "Choose all that apply",
            es: "Choose all that apply",
            gl: "Choose all that apply",
          },
          options: [{ value: "ux", label: { en: "Usability", es: "Usability", gl: "Usability" } }],
        }}
        value={[]}
        disabled
        onChange={() => {}}
      />,
    ),
  );
  getByRole(host, "group", { name: "Strengths" });
  const checkbox = getByRole(host, "checkbox", {
    name: "Usability",
    description: "Choose all that apply",
  });
  expect((checkbox as HTMLButtonElement).disabled).toBe(true);
});

it("reads in the person's language, and in English where it is not translated (H36, H44)", () => {
  locale.language = "es";
  act(() =>
    root.render(
      <QuestionField
        question={{
          key: "areas",
          kind: "multi_choice",
          label: { en: "Areas", es: "Áreas", gl: "Áreas" },
          description: { en: "Pick some", es: " ", gl: "" },
          options: [{ value: "a", label: { en: "Health", es: "Salud", gl: "Saúde" } }],
          required: false,
        }}
        value={[]}
        disabled={false}
        onChange={() => {}}
      />,
    ),
  );
  for (const text of ["Áreas", "Pick some", "Salud"]) {
    expect(getByText(host, text)).toBeTruthy();
  }
});

it("leaves a cleared number unanswered instead of scoring zero (H36)", () => {
  const onChange = vi.fn();
  act(() =>
    root.render(
      <QuestionField
        question={{
          key: "users",
          kind: "integer",
          label: { en: "Users", es: "Users", gl: "Users" },
          required: true,
        }}
        value={4}
        disabled={false}
        onChange={onChange}
      />,
    ),
  );
  act(() => void fireEvent.change(getByRole(host, "spinbutton"), { target: { value: "" } }));
  expect(onChange).toHaveBeenLastCalledWith("");
});

it("does not answer a yes or no question for the judge (H36)", async () => {
  const onChange = vi.fn();
  act(() =>
    root.render(
      <QuestionField
        question={{
          key: "works",
          kind: "boolean",
          label: { en: "Works", es: "Works", gl: "Works" },
          required: true,
        }}
        value=""
        disabled={false}
        onChange={onChange}
      />,
    ),
  );
  expect(host.querySelector('[aria-checked="true"], [aria-pressed="true"]')).toBeNull();
  await act(async () => fireEvent.click(getByRole(host, "radio", { name: "noLabel" })));
  expect(onChange).toHaveBeenLastCalledWith(false);
});
