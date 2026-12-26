import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { useSaveError } from "@/hooks/use-save-error";
import { CharacterCount } from "./character-count";
import { ContextualSaveBar } from "./contextual-save-bar";
import { DateTimeInput } from "./datetime-input";
import { FileUploadField } from "./file-upload-field";
import { ProjectImagesField } from "./project-images-field";
import { TemplateFieldControl } from "./template-field-control";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string, values?: { count?: number }) =>
      values?.count === undefined ? key : `${key}:${values.count}`,
  }),
  pickText: (text: { en: string }) => text.en,
}));
vi.mock("@/lib/event-time", async (original) => ({
  ...(await original<typeof import("@/lib/event-time")>()),
  useEventZoneHint: () => null,
}));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ status: "authenticated" }) }));
vi.mock("@/lib/env", () => ({ API_URL: "https://api.test" }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  // A field that reads a catalogue stays loading: the real network would answer mid-test.
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const render = (node: React.ReactNode) => act(async () => root.render(node));
const settle = () =>
  act(async () => new Promise<void>((done) => requestAnimationFrame(() => done())));

describe("focus after emptying a field", () => {
  it("goes to the date when the date is cleared", async () => {
    function Host() {
      const [value, setValue] = useState("2026-11-01T12:00");
      return <DateTimeInput id="starts" aria-label="Starts" value={value} onChange={setValue} />;
    }
    await render(<Host />);
    await act(async () => userEvent.click(getByRole(host, "button", { name: "clearDate" })));
    await settle();
    expect(document.activeElement?.id).toBe("starts");
  });

  it("goes to the choose button when the file is removed", async () => {
    function Host() {
      const [value, setValue] = useState("key-1");
      return (
        <FileUploadField
          id="cv"
          uploadPath="/u"
          fileName="cv.pdf"
          fieldKey="cv"
          value={value}
          onChange={setValue}
        />
      );
    }
    await render(<Host />);
    const remove = [...host.querySelectorAll("button")].find((button) =>
      /remove/i.test(button.getAttribute("aria-label") ?? button.textContent ?? ""),
    );
    await act(async () => userEvent.click(remove as HTMLButtonElement));
    await settle();
    expect(document.activeElement?.tagName).toBe("BUTTON");
    expect(host.contains(document.activeElement)).toBe(true);
  });

  it("goes to the next photo, then to the add button", async () => {
    function Host() {
      const [value, setValue] = useState(["a", "b"]);
      const files = ["a", "b"].map((key) => ({
        objectKey: key,
        url: `/f/${key}`,
        fileName: `${key}.jpg`,
      }));
      return (
        <ProjectImagesField
          uploadPath="/u"
          value={value}
          files={files as never}
          onChange={setValue}
        />
      );
    }
    await render(<Host />);
    const remove = (name: string) =>
      host.querySelector(`button[aria-label="removePhoto: ${name}"]`) as HTMLButtonElement;
    await act(async () => userEvent.click(remove("a.jpg")));
    await settle();
    expect(document.activeElement).toBe(remove("b.jpg"));
    await act(async () => userEvent.click(remove("b.jpg")));
    await settle();
    expect(document.activeElement?.textContent).toBe("addPhotos");
  });
});

it("names the time after its field", async () => {
  await render(
    <>
      <span id="ends-label">Ends</span>
      <DateTimeInput id="ends" value="" onChange={() => {}} />
    </>,
  );
  const time = host.querySelector('input[data-part="time"]');
  const name = time
    ?.getAttribute("aria-labelledby")
    ?.split(" ")
    .map((id) => document.getElementById(id)?.textContent)
    .join(" ");
  expect(name).toBe("Ends timeLabel");
});

describe("application fields", () => {
  const text = (en: string) => ({ en, es: en, gl: en });
  const kinds = [
    "text",
    "textarea",
    "select",
    "multiselect",
    "library",
    "checkbox",
    "birth_year",
    "date",
    "number",
    "phone",
    "university",
    "degree",
    "city",
    "file",
    "images",
  ];
  it.each(kinds)("announces %s as required and wrong", async (kind) => {
    await render(
      <TemplateFieldControl
        field={{
          key: "answer",
          label: text("Answer"),
          kind,
          required: true,
          library_id: "3d1c1b1e-0000-4000-8000-000000000000",
          options: [{ value: "one", label: text("One") }],
        }}
        value={undefined}
        error="Say something"
        onChange={() => undefined}
        onBlur={() => undefined}
        lang="en"
        uploadPath="/u"
      />,
    );
    const invalid = [...host.querySelectorAll('[aria-invalid="true"]')];
    expect(invalid.length).toBeGreaterThan(0);
    // A file is picked from a button, a role that takes no aria-required: its label says it.
    if (kind === "file" || kind === "images")
      expect(host.querySelector("label")?.textContent).toContain("required");
    else expect(host.querySelector('[aria-required="true"], [required]')).not.toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Say something");
  });
});

describe("CharacterCount", () => {
  it("counts, and says how many are left over", async () => {
    await render(<CharacterCount id="count" value="abc" max={10} />);
    expect(host.querySelector("#count")?.textContent).toContain("3 / 10");
    await render(<CharacterCount id="count" value={"a".repeat(12)} max={10} />);
    expect(host.querySelector("#count")?.textContent).toBe("charactersOver:2");
  });

  it("speaks near the limit only after a pause", async () => {
    vi.useFakeTimers();
    await render(<CharacterCount id="count" value={"a".repeat(99)} max={100} />);
    const spoken = () => host.querySelector('[role="status"]')?.textContent;
    expect(spoken()).toBe("");
    await act(async () => vi.advanceTimersByTime(900));
    expect(spoken()).toBe("charactersLeft:1");
  });
});

it("reads a choice's error and its need with the group", async () => {
  await render(
    <RadioGroup label="Food" value={null} onValueChange={() => {}} required error="Choose">
      <RadioOption value="a" label="A" />
      <RadioOption value="b" label="B" />
    </RadioGroup>,
  );
  const group = getByRole(host, "radiogroup", { name: /^Food/ });
  expect(group.getAttribute("aria-required")).toBe("true");
  expect(group.getAttribute("aria-invalid")).toBe("true");
  const described = document.getElementById(group.getAttribute("aria-describedby") ?? "");
  expect(described?.textContent).toBe("Choose");
});

it("keeps the save bar with the reason until the next edit", async () => {
  function Host() {
    const [value, setValue] = useState("a");
    const { saveError, failSave } = useSaveError(value);
    return (
      <>
        <button type="button" onClick={() => failSave("The name is taken")}>
          fail
        </button>
        <button type="button" onClick={() => setValue("b")}>
          edit
        </button>
        <ContextualSaveBar dirty pending={false} error={saveError} onDiscard={() => {}} />
      </>
    );
  }
  await render(<Host />);
  const status = host.querySelector('[role="status"]');
  expect(status?.textContent).toBe("unsavedChanges");
  await act(async () => userEvent.click(getByRole(host, "button", { name: "fail" })));
  expect(host.querySelector('[role="alert"]')?.textContent).toBe("The name is taken");
  expect(status?.textContent).toBe("saveStateError");
  await act(async () => userEvent.click(getByRole(host, "button", { name: "edit" })));
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(status?.textContent).toBe("unsavedChanges");
});
