import { describe, expect, it, vi } from "vitest";
import { playVisit, VISIT_EVERY_S } from "./tv-visit-motion";

function stageOf(widthEm: number) {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const played: Keyframe[][] = [];
  const animate = vi.fn((frames: Keyframe[]) => {
    played.push(frames);
    return { cancel: vi.fn() };
  });
  const stage = document.createElement("div");
  stage.style.fontSize = "16px";
  Object.defineProperty(stage, "clientWidth", { value: widthEm * 16 });
  stage.innerHTML = `<div data-visit="tip"><div data-visit="sofa"></div><div data-visit="walk">
    <div data-visit="jump"><div data-visit="bob"><i data-part="leg"></i><i data-part="leg"></i></div></div>
  </div></div>`;
  for (const element of stage.querySelectorAll("*")) Object.assign(element, { animate });
  return { stage, played };
}

describe("the mascot's visit to the TV (H41)", () => {
  // The browser rejects keyframes whose offsets go backwards or past the end.
  it.each([9, 40, 80, 250])("fits the cycle, in order, on a stage %i em wide", (widthEm) => {
    const { stage, played } = stageOf(widthEm);
    playVisit(stage, -VISIT_EVERY_S * 500);
    expect(played.length).toBeGreaterThan(0);
    for (const frames of played) {
      const offsets = frames.map((frame) => frame.offset as number);
      expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
      expect(offsets[0]).toBeGreaterThanOrEqual(0);
      expect(offsets.at(-1)).toBe(1);
    }
  });

  it("stays away from a stage that is not on screen", () => {
    const { stage, played } = stageOf(0);
    playVisit(stage, 0);
    expect(played).toEqual([]);
  });
});
