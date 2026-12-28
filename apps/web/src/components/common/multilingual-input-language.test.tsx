import { getByText } from "@testing-library/dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MultilingualInput } from "./multilingual-input";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

it("opens multilingual content in a language containing text (H44)", async () => {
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
