import { describe, expect, it } from "vitest";
import { onlyWeightsDiffer, sheetComplete, teamResult, weightedTotal } from "./judging-scores.js";
import { type Question, questionnaireSchema } from "./questions.js";

const label = { en: "x", es: "x", gl: "x" };
const idea: Question = {
  key: "idea",
  kind: "scale",
  label,
  required: false,
  min: 0,
  max: 10,
  weight: 60,
};
const demo: Question = { ...idea, key: "demo", max: 5, weight: 40 };
const track: Question = {
  key: "track",
  kind: "single_choice",
  label,
  required: false,
  options: [
    { value: "ai", label },
    { value: "web", label },
  ],
};
const sheet = (scores: Record<string, unknown>, notes: string | null = null) => ({ scores, notes });

describe("weighted total (H44)", () => {
  it("adds each score's share of its range by its weight", () => {
    expect(weightedTotal([idea, demo], { idea: 8, demo: 3 })).toBe(72);
  });

  it("starts the range at its minimum and only cares about the proportion of the weights", () => {
    const oneToFive = { ...idea, min: 1, max: 5, weight: 3 };
    expect(weightedTotal([oneToFive], { idea: 1 })).toBe(0);
    expect(weightedTotal([oneToFive, { ...demo, weight: 1 }], { idea: 5, demo: 0 })).toBe(75);
  });

  it("has no total without weights or while one is blank", () => {
    expect(weightedTotal([{ ...idea, weight: undefined }], { idea: 8 })).toBeNull();
    expect(weightedTotal([idea, demo], { idea: 8 })).toBeNull();
  });

  it("refuses a weight on a number without a range", () => {
    const open = { key: "n", kind: "integer", label, weight: 1 };
    expect(questionnaireSchema.safeParse([open]).success).toBe(false);
    expect(questionnaireSchema.safeParse([{ ...open, min: 0, max: 5 }]).success).toBe(true);
  });
});

describe("complete sheet (H36)", () => {
  it("needs every required and weighted answer, and something written", () => {
    expect(sheetComplete([idea, track], sheet({ idea: 0 }))).toBe(true);
    expect(sheetComplete([idea, track], sheet({ track: "ai" }))).toBe(false);
    expect(sheetComplete([track], sheet({}))).toBe(false);
    expect(sheetComplete([], sheet({}, " "))).toBe(false);
    expect(sheetComplete([], sheet({}, "Clear pitch"))).toBe(true);
  });
});

describe("team result (H36)", () => {
  it("averages numbers and keeps both choices when the judges disagree", () => {
    const result = teamResult(
      [idea, demo, track],
      [sheet({ idea: 8, demo: 3, track: "ai" }, "good"), sheet({ idea: 1, demo: 5, track: "web" })],
    );
    expect(result).toEqual({
      scores: { idea: 4.5, demo: 4, track: ["ai", "web"] },
      notes: "good",
      total: 59,
    });
  });
});

describe("weights of a form in use (H44)", () => {
  it("tells a change of weights from any other", () => {
    expect(
      onlyWeightsDiffer(
        [idea, demo],
        [
          { ...idea, weight: 10 },
          { ...demo, weight: undefined },
        ],
      ),
    ).toBe(true);
    const text = { key: "why", kind: "long_text", label };
    expect(onlyWeightsDiffer([text], [{ ...text, required: false, maxLength: 5000 }])).toBe(true);
    expect(onlyWeightsDiffer([idea, demo], [demo, idea])).toBe(false);
    expect(onlyWeightsDiffer([idea], [{ ...idea, max: 5 }])).toBe(false);
    expect(onlyWeightsDiffer([idea], [{ ...idea, label: { ...label, en: "y" } }])).toBe(false);
  });
});
