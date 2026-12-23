import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownField } from "./markdown-field";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function Field({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return <MarkdownField id="description" label="Description" value={value} onChange={setValue} />;
}

describe("MarkdownField (H48)", () => {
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

  const textarea = () => container.querySelector("textarea") as HTMLTextAreaElement;
  const button = (name: string) =>
    [...container.querySelectorAll("button")].find(
      (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
    ) as HTMLButtonElement;

  it("formats the selection and renders it in the preview", async () => {
    const user = userEvent.setup();
    act(() => root.render(<Field initial="hello" />));
    textarea().setSelectionRange(0, 5);
    await act(async () => user.click(button("markdownBold")));
    expect(textarea().value).toBe("**hello**");
    expect(textarea().selectionStart).toBe(2);

    await act(async () =>
      user.click(container.querySelector<HTMLElement>('input[value="preview"]') as HTMLElement),
    );
    expect(container.querySelector("textarea")).toBeNull();
    expect(container.querySelector("strong")?.textContent).toBe("hello");
    expect(button("markdownBold").disabled).toBe(true);
  });

  it("continues a list on Enter", async () => {
    const user = userEvent.setup();
    act(() => root.render(<Field initial="- one" />));
    await act(async () => user.type(textarea(), "{Enter}two"));
    expect(textarea().value).toBe("- one\n- two");
  });

  it("can only write, for text with its own preview, and can be read only", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const field = { id: "body", label: "Body", value: "- one", onChange, writeOnly: true };
    act(() => root.render(<MarkdownField {...field} textBox={{ readOnly: true }} />));
    expect(button("preview")).toBeUndefined();
    expect(button("markdownBold").disabled).toBe(true);
    await act(async () => user.type(textarea(), "{Enter}two"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
