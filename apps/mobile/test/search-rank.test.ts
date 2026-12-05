import { byRelevance } from "@/lib/search-rank";

describe("byRelevance (H48, H61)", () => {
  const names = ["Javascript", "Embedded Java", "Rust", "Jáva"];

  it("puts exact, then prefix, then word-prefix matches first, ignoring accents", () => {
    expect(byRelevance(names, "java", (n) => n)).toEqual([
      "Jáva",
      "Javascript",
      "Embedded Java",
      "Rust",
    ]);
  });

  it("keeps the given order without a query", () => {
    expect(byRelevance(names, " ", (n) => n)).toEqual(names);
  });
});
