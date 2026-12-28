import { projectPrizes } from "@hackos/shared/project-prizes";
import { describe, expect, it } from "vitest";

const challenges = [{ id: 1 }, { id: 2 }, { id: 3 }];

describe("projectPrizes (H18, H60)", () => {
  it("follows the project's challenges, so the order does not tell the places", () => {
    const winners = [
      { challengeId: 3, rank: 1 },
      { challengeId: 1, rank: 3 },
    ];
    const { won, others } = projectPrizes({ challenges, winners });
    expect(won.map((win) => win.challengeId)).toEqual([1, 3]);
    expect(others).toEqual([{ id: 2 }]);
  });

  it("keeps a prize from a challenge of the same queue group the project did not enter", () => {
    const { won, others } = projectPrizes({
      challenges,
      winners: [{ challengeId: 9 }, { challengeId: 2 }],
    });
    expect(won.map((win) => win.challengeId)).toEqual([2, 9]);
    expect(others).toEqual([{ id: 1 }, { id: 3 }]);
  });

  it("leaves every challenge as entered while nothing is published", () => {
    expect(projectPrizes({ challenges })).toEqual({ won: [], others: challenges });
  });
});
