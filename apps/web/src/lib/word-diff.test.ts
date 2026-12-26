import { describe, expect, it } from "vitest";
import { diffWords } from "./word-diff";

describe("diffWords", () => {
  it("marks only the words that differ", () => {
    expect(diffWords("Abrimos a las 9 en punto", "Abrimos a las 10 en punto")).toEqual([
      { text: "Abrimos a las " },
      { text: "9", change: "removed" },
      { text: "10", change: "added" },
      { text: " en punto" },
    ]);
  });

  it("rebuilds both texts from its pieces", () => {
    const before = "La cena es a las nueve.\nTraed la acreditación";
    const after = "La cena es hoy a las diez.\nTraed la pulsera y la acreditación";
    const pieces = diffWords(before, after) ?? [];
    const side = (skip: string) =>
      pieces
        .filter(({ change }) => change !== skip)
        .map(({ text }) => text)
        .join("");
    expect(side("added")).toBe(before);
    expect(side("removed")).toBe(after);
  });

  it("gives up on texts too long to compare", () => {
    expect(diffWords("a ".repeat(2000), "b")).toBeNull();
  });
});
