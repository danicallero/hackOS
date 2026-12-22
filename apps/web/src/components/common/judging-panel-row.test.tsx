import type { Question } from "@hackos/shared/questions";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { JudgingPanelBuilder } from "@/components/forms/questionnaire-builder";

vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "es" };
  return { useLocale: () => value };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});

describe("judging criteria rows (H44)", () => {
  it("shows the label in the active language, type and requirement, not the key", async () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    const questions: Question[] = [
      {
        key: "innovation_key",
        kind: "scale",
        min: 0,
        max: 10,
        required: true,
        label: { en: "Innovation", es: "Innovación", gl: "" },
      },
      { key: "notes_key", kind: "boolean", required: false, label: { en: "Demo", es: "", gl: "" } },
    ];
    await act(async () =>
      root.render(<JudgingPanelBuilder value={questions} onChange={vi.fn()} />),
    );
    expect(container.textContent).toContain("Innovación");
    expect(container.textContent).toContain("typeNumeric010, required");
    expect(container.textContent).toContain("Demo");
    expect(container.textContent).toContain(", optional");
    expect(container.textContent).not.toContain("_key");
    act(() => root.unmount());
  });
});
