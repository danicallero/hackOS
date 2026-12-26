/**
 * H29: how the projects still to come may be spread over the queues. Nobody knows which challenge
 * will be the popular one, so a plan is tried with many spreads and one of them is shown.
 */

export type Random = () => number;

/** The same numbers always give the same sequence (mulberry32). */
export function randomFrom(...numbers: number[]): Random {
  let state = numbers.reduce((mixed, number) => {
    const next = Math.imul(mixed ^ number, 0x9e3779b1);
    return next ^ (next >>> 15);
  }, 0x2545f491);
  return () => {
    state = Math.imul(state + 0x6d2b79f5, 1); // keeps 32 bits
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

export interface Spread {
  peoplePerTeam: number;
  /** How many projects enter each number of challenges, besides the one everybody presents to. */
  byChallenges: [challenges: number, projects: number][];
  /** Teams of each of those challenges against the others, the most chosen first. */
  popularity: number[];
  /** Share of the projects with somebody who is also in another one. */
  sharedProjects: number;
}

/** An ordinary hackathon, in round numbers. A past edition of the installation replaces it. */
export const USUAL_SPREAD: Spread = {
  peoplePerTeam: 3,
  byChallenges: [
    [0, 20],
    [1, 75],
    [2, 5],
  ],
  // The most chosen gets four times the teams of the least chosen.
  popularity: [4, 1],
  // One team in twenty brings two.
  sharedProjects: 0.1,
};

/** The spread counts as much as this many real projects, so the real ones soon decide. */
const SPREAD_WEIGHT = 20;

export interface SpreadQueue {
  /** Everybody presents to it. */
  mandatory: boolean;
  /** Real teams so far. */
  teams: number;
  /** The organiser expects it among the most chosen. */
  popular: boolean;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Between the most chosen challenge (0) and the least chosen one (1). */
function popularityAt(popularity: number[], place: number) {
  const at = place * (popularity.length - 1);
  const low = popularity[Math.floor(at)] ?? 1;
  const high = popularity[Math.ceil(at)] ?? low;
  return low + (high - low) * (at - Math.floor(at));
}

/** How many queues a project enters, besides the mandatory ones. At least one without them. */
export function challengesOf(spread: Spread, queues: Pick<SpreadQueue, "mandatory">[]) {
  const open = queues.filter((queue) => !queue.mandatory).length;
  const least = open < queues.length ? 0 : 1;
  return spread.byChallenges.map(([challenges, projects]): [number, number] => [
    Math.min(open, Math.max(least, challenges)),
    projects,
  ]);
}

/** The teams of each queue in one possible event: the real ones and a draw of the rest. */
export function spreadTeams(
  spread: Spread,
  queues: SpreadQueue[],
  { known, expected }: { known: number; expected: number },
  random: Random,
): number[] {
  // Each queue by its place in the list. The mandatory ones have everybody, so no weight.
  const open = queues.flatMap((queue, index) => (queue.mandatory ? [] : index));
  const drawn = queues.map((queue) => random() - (queue.popular ? 1 : 0));
  const weights = queues.map(() => 0);
  [...open]
    .sort((a, b) => (drawn[a] ?? 0) - (drawn[b] ?? 0))
    .forEach((queue, place) => {
      weights[queue] = popularityAt(spread.popularity, place / Math.max(1, open.length - 1));
    });
  const real = sum(open.map((index) => queues[index]?.teams ?? 0));
  const counts = challengesOf(spread, queues);
  const usual =
    sum(counts.map(([challenges, projects]) => challenges * projects)) /
    sum(counts.map(([, projects]) => projects));
  const each = (usual * SPREAD_WEIGHT + real) / (SPREAD_WEIGHT + known);
  const coming = Math.max(0, expected - known);
  return queues.map(({ mandatory, teams }, index) => {
    if (mandatory) return teams + coming;
    const drawnShare = (weights[index] ?? 0) / sum(weights);
    const share = (drawnShare * SPREAD_WEIGHT + teams) / (SPREAD_WEIGHT + real);
    return teams + Math.min(coming, Math.round(coming * each * share));
  });
}
