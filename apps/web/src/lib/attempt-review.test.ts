import type { Question } from "@hackos/shared/questions";
import { describe, expect, it } from "vitest";
import { answerText } from "./attempt-review";

const i18n = (en: string) => ({ en, es: en, gl: en });

const panel: Question[] = [
  { key: "score", kind: "scale", label: i18n("Score"), min: 0, max: 10, required: true },
  { key: "notes_free", kind: "long_text", label: i18n("Comments"), required: false },
  {
    key: "tags",
    kind: "multi_choice",
    label: i18n("Tags"),
    required: true,
    options: [{ value: "a", label: i18n("Ambitious") }],
  },
  { key: "ship", kind: "boolean", label: i18n("Shippable"), required: true },
] as Question[];

describe("attempt review shared rules (H36, H46)", () => {
  it("reads an answer aloud, a zero and a no included", () => {
    const t = ((key: string) => key) as unknown as Parameters<typeof answerText>[2];
    const read = (index: number, value: unknown) => answerText(panel[index], value, t, "en");
    expect(read(0, 0)).toBe("0");
    expect(read(0, undefined)).toBeNull();
    expect(read(2, ["a", "gone"])).toBe("Ambitious, gone");
    expect(read(2, [])).toBeNull();
    expect(read(3, false)).toBe("noLabel");
    // Judges who disagree on a yes or no.
    expect(read(3, [true, false])).toBe("yesLabel, noLabel");
  });
});
