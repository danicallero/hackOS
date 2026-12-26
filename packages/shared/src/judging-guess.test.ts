import { describe, expect, it } from "vitest";
import { expectedTeams, guessJudging, type PastYear } from "./judging-guess";

/** H29: invented years. Shares are of the projects of that year. */
const year = (
  number: number,
  projects: number,
  shares: Record<string, number>,
  own: Partial<PastYear> = {},
): PastYear => ({
  year: number,
  projects,
  people: projects * 4,
  peoplePerTeam: 3,
  challenges: Object.entries(shares).map(([name, share]) => ({
    name: `Best use of ${name}`,
    enterprise: null,
    teams: Math.round(projects * share),
  })),
  sharedProjects: Math.round(projects / 10),
  byChallenges: [[1, projects]],
  ...own,
});
const queue = (id: number, enterpriseName: string, teams = 0) => ({
  id,
  name: `Queue ${id}`,
  enterpriseName,
  mandatory: false,
  teams,
});
const nobody = { people: null, projects: 0, queues: [] };

const YEARS = [
  year(2023, 70, { Acme: 0.4, Birch: 0.2, Cedar: 0.1 }, { people: 300 }),
  year(2024, 90, { Acme: 0.35, Birch: 0.25, Dune: 0.12 }, { people: 330 }),
  year(2025, 110, { Acme: 0.3, Cedar: 0.12, Elm: 0.2 }, { people: 460 }),
];

describe("guessJudging (H29)", () => {
  it("says nothing without years, and admits when there is only one", () => {
    expect(guessJudging([], nobody)).toBeNull();
    const guess = guessJudging(YEARS.slice(0, 1), { ...nobody, queues: [queue(1, "Acme")] });
    expect(guess?.projects).toEqual({ value: 70, range: null });
    expect(guess?.shares.get(1)?.range).toBeNull();
  });

  it("counts each year half as much as the next, and rounds what it cannot know", () => {
    // (110 + 90 / 2 + 70 / 4) / 1.75 = 98.6
    expect(guessJudging(YEARS, nobody)?.projects).toEqual({ value: 100, range: [70, 110] });
    expect(guessJudging(YEARS, nobody)?.years).toEqual([2025, 2024, 2023]);
  });

  it("follows the people accepted, once the selection is well under way", () => {
    expect(guessJudging(YEARS, { ...nobody, people: 600 })?.projects.value).toBe(150);
    expect(guessJudging(YEARS, { ...nobody, people: 12 })?.projects.value).toBe(100);
  });

  it("gives a company its own share, and the middle one to a new company", () => {
    const guess = guessJudging(YEARS, {
      ...nobody,
      queues: [queue(1, "Acme"), queue(2, "Élm"), queue(3, "Newcomer")],
    });
    expect(guess?.shares.get(1)?.value).toBeCloseTo(0.33, 2);
    // Not only the accents: Elm came one year, so there is no range.
    expect(guess?.shares.get(2)).toEqual({ value: 0.2, range: null });
    expect(guess?.shares.get(3)?.value).toBeCloseTo(guess?.middleShare ?? 0);
  });

  it("puts new companies in the order of the projects so far", () => {
    const queues = [queue(1, "Small", 1), queue(2, "Large", 9)];
    const shares = guessJudging(YEARS, { people: null, projects: 20, queues })?.shares;
    expect(shares?.get(2)?.value).toBeGreaterThan(shares?.get(1)?.value ?? 1);
  });

  it("leaves the real teams alone and adds the rest", () => {
    const share = { value: 0.3, range: [0.2, 0.4] as [number, number] };
    expect(expectedTeams(share, { teams: 5, projects: 20 }, 100)).toEqual({
      value: 29,
      range: [21, 37],
    });
    expect(expectedTeams(share, { teams: 5, projects: 20 }, 20).value).toBe(5);
  });

  it("comes close to a year it has not seen", () => {
    const errors = YEARS.map((left) => {
      const queues = left.challenges.map((own, id) => queue(id, own.name.split(" ").at(-1) ?? ""));
      const others = YEARS.filter((own) => own !== left);
      const guess = guessJudging(others, { people: left.people, projects: 0, queues });
      if (!guess) throw new Error("no guess");
      const teams = left.challenges.map((own, id) => {
        const share = guess.shares.get(id);
        if (!share) throw new Error("no share");
        const { value } = expectedTeams(share, { teams: 0, projects: 0 }, guess.projects.value);
        return Math.abs(value - own.teams);
      });
      return {
        projects: Math.abs(guess.projects.value - left.projects) / left.projects,
        teams: teams.reduce((sum, own) => sum + own, 0) / teams.length,
      };
    });
    for (const error of errors) {
      expect(error.projects).toBeLessThan(0.15);
      expect(error.teams).toBeLessThan(8);
    }
  });
});
