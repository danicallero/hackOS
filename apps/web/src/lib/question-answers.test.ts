import type { Question } from "@hackos/shared/questions";
import { describe, expect, it } from "vitest";
import { answerHasValue, answerProblems, normalizeAnswers } from "./question-answers";

const base = { label: { en: "q", es: "q", gl: "q" }, required: false };
const panel = [
  { ...base, key: "fit", kind: "scale", min: 2, max: 8 },
  { ...base, key: "count", kind: "integer" },
  { ...base, key: "ratio", kind: "float", min: 0.5 },
  { ...base, key: "ok", kind: "boolean" },
  { ...base, key: "tags", kind: "multi_choice", options: [] },
  { ...base, key: "note", kind: "short_text", maxLength: 10 },
] as unknown as Question[];

describe("normalizeAnswers", () => {
  it("fills missing and null answers with each kind's neutral default", () => {
    expect(normalizeAnswers(panel, { note: null })).toEqual({
      fit: "",
      count: "",
      ratio: "",
      ok: "",
      tags: [],
      note: "",
    });
    expect(normalizeAnswers(panel, undefined)).toEqual(normalizeAnswers(panel, {}));
  });

  it("coerces stored values to the shape each control expects", () => {
    expect(
      normalizeAnswers(panel, {
        fit: "7",
        count: "3",
        ratio: "1.25",
        ok: 1,
        tags: [1, "b"],
        note: 42,
      }),
    ).toEqual({ fit: 7, count: 3, ratio: 1.25, ok: true, tags: ["1", "b"], note: "42" });
  });

  it("keeps a cleared number unanswered and a stored zero answered (H36)", () => {
    expect(normalizeAnswers(panel, { fit: "", count: 0 })).toMatchObject({ fit: "", count: 0 });
  });

  it("resets a non-array multi-choice value and drops answers with no question", () => {
    const out = normalizeAnswers(panel, { tags: "a", orphan: "x" });
    expect(out.tags).toEqual([]);
    expect(out).not.toHaveProperty("orphan");
  });
});

describe("answerProblems", () => {
  it("names what the server would refuse, and nothing for a blank (H36)", () => {
    const messages = (answers: Record<string, unknown>) =>
      Object.fromEntries(
        [...answerProblems(panel, answers as never)].map(([key, { message }]) => [key, message]),
      );
    expect(messages({ fit: "", count: "", note: "" })).toEqual({});
    expect(messages({ fit: 9, count: 1.5, ratio: 0.1, note: "x".repeat(11) })).toEqual({
      fit: "numberBetween",
      count: "numberWhole",
      ratio: "numberAtLeast",
      note: null,
    });
  });
});

describe("answerHasValue", () => {
  it.each([
    [undefined, false],
    [null, false],
    ["", false],
    [[], false],
    [0, true],
    [false, true],
    ["x", true],
    [["a"], true],
  ])("%j -> %s", (value, expected) => {
    expect(answerHasValue(value as never)).toBe(expected);
  });
});
