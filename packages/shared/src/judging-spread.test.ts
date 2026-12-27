import { describe, expect, it } from "vitest";
import { type DayInput, judgingOutlook } from "./judging-day";
import { fewestRooms } from "./judging-plan";
import { randomFrom, type SpreadQueue, spreadTeams, USUAL_SPREAD } from "./judging-spread";

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const everybody: SpreadQueue = { mandatory: true, teams: 0, popular: false };
const company: SpreadQueue = { mandatory: false, teams: 0, popular: false };
const event = [everybody, ...upTo(10).map(() => company)];
const draw = (queues: SpreadQueue[], seed = 1, known = 0, spread = USUAL_SPREAD) =>
  spreadTeams(spread, queues, { known, expected: 150 }, randomFrom(seed));

describe("spreadTeams (H29)", () => {
  it("puts every project in the general queue and most of them in one more", () => {
    const [general, ...others] = draw(event);
    expect(general).toBe(150);
    expect(sum(others)).toBeGreaterThan(120);
    expect(sum(others)).toBeLessThan(135);
    expect(Math.max(...others)).toBeGreaterThanOrEqual(3 * Math.min(...others));
  });

  it("repeats itself with the same number, and another one changes who is popular", () => {
    expect(draw(event, 7)).toEqual(draw(event, 7));
    const popular = upTo(30).map((seed) => {
      const [, ...others] = draw(event, seed);
      return others.indexOf(Math.max(...others));
    });
    expect(new Set(popular).size).toBeGreaterThan(5);
  });

  it("puts a queue that usually fills up among the most chosen", () => {
    const queues = event.map((queue, index) => (index === 4 ? { ...queue, popular: true } : queue));
    for (const seed of upTo(10)) {
      const [, ...others] = draw(queues, seed);
      expect(others[3]).toBe(Math.max(...others));
    }
  });

  it("follows the real projects more and more as they arrive", () => {
    const at = (known: number) => {
      const queues = [
        { ...everybody, teams: known },
        { ...company, teams: known },
        { ...company, teams: 0 },
      ];
      const second = upTo(20).map((seed) => draw(queues, seed, known)[2] ?? 0);
      return sum(second) / second.length;
    };
    expect(at(100)).toBeLessThan(at(20));
    expect(at(20)).toBeLessThan(at(0));
    const all = [
      { ...everybody, teams: 150 },
      { ...company, teams: 40 },
    ];
    expect(draw(all, 1, 150)).toEqual([150, 40]);
  });

  it("copies the spread of a past edition", () => {
    const past = {
      ...USUAL_SPREAD,
      byChallenges: [[1, 60]] as [number, number][],
      popularity: [50, 10],
    };
    const [, ...others] = draw([everybody, company, company], 1, 0, past);
    expect([...others].sort((a, b) => b - a)).toEqual([125, 25]);
  });

  it("without a general queue, puts every project somewhere", () => {
    expect(sum(draw([company, company, company]))).toBeGreaterThanOrEqual(150);
  });
});

describe("150 projects with ten company queues (H29, H39)", () => {
  const days = upTo(40).map((seed) => draw(event, seed));
  const input = (roomsOf: (index: number) => number, doorPlaces: number): DayInput => ({
    projects: 150,
    days,
    teams: days[0] ?? [],
    queues: event.map(({ mandatory }, index) => ({
      id: index + 1,
      mandatory,
      presentationMinutes: 5,
      preparationMinutes: 1,
      rooms: upTo(roomsOf(index)).map(() => ({ doorPlaces, busyFor: 0 })),
      placed: [],
      toPlace: [],
      inside: [],
    })),
    sharedPeople: [],
    sharedProjects: USUAL_SPREAD.sharedProjects,
    byChallenges: USUAL_SPREAD.byChallenges,
    handoffMinutes: 5,
  });

  it("needs 16 rooms at most for four hours, on a bad day too", () => {
    const needed = event.map((_, index) => {
      const fullTeams = Math.max(...days.map((teams) => teams[index] ?? 0));
      const queue = { id: index, teams: 0, fullTeams, presentationMinutes: 5 };
      return fewestRooms({ ...queue, preparationMinutes: 1, rooms: [] }, 200) ?? 0;
    });
    expect(sum(needed)).toBeLessThanOrEqual(16);
    const outlook = judgingOutlook(input((index) => needed[index] ?? 1, 2));
    expect(outlook.badEnd).toBeLessThanOrEqual(240);
    expect(outlook.badEnd).toBeGreaterThanOrEqual(outlook.usualEnd);
  });

  it("asks for a second team at the doors of the general queue", () => {
    const one = judgingOutlook(input((index) => (index === 0 ? 5 : 1), 1));
    const two = judgingOutlook(input((index) => (index === 0 ? 5 : 1), 2));
    expect(one.queues[0]?.places).toBe(2);
    expect(one.usualEnd - two.usualEnd).toBeGreaterThan(20);
  });
});
