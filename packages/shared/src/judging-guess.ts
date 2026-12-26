import type { PastEditionShape } from "@hackos/shared/judging-plan";

/**
 * H29: how many projects and teams per queue to expect, from past years. Only totals come in, and
 * every step can be explained in a sentence: each year counts half as much as the one after it.
 */

/** What is kept of a past year. The challenge every project presents to is not in the list. */
export interface PastYear {
  year: number;
  projects: number;
  /** Accepted or confirmed, null when it is not known. */
  people: number | null;
  peoplePerTeam: number | null;
  challenges: { name: string; enterprise: string | null; teams: number }[];
  /** Projects with somebody who was also in another one. */
  sharedProjects: number;
  /** How many projects entered each number of those challenges. */
  byChallenges: [challenges: number, projects: number][];
}

export interface GuessQueue {
  id: number;
  name: string;
  enterpriseName: string;
  mandatory: boolean;
  /** Real teams so far. */
  teams: number;
}

export interface Guess {
  value: number;
  /** The furthest years. Null when there is only one. */
  range: [low: number, high: number] | null;
}

export interface JudgingGuess {
  /** The newest first. */
  years: number[];
  projects: Guess;
  /** Share of the projects in each queue, from 0 to 1. The mandatory ones are not here. */
  shares: Map<number, Guess>;
  /** For a challenge nobody knows yet. */
  middleShare: number;
  peoplePerTeam: number | null;
  /** Share of the projects that share people with another. */
  sharedProjects: number;
  byChallenges: [challenges: number, projects: number][];
}

const YEAR_WEIGHT = 0.5;
/** With fewer accepted people than this share of a past year, the selection is not over. */
const PEOPLE_KNOWN_FROM = 0.5;
/** Before this many projects, the order of the queues is chance. */
const ORDER_KNOWN_FROM = 10;
const ROUND_TO = 5;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => sum(values) / Math.max(1, values.length);
const limit = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));

/** `values`: one per year, the newest first; null when that year says nothing. */
function weigh(values: (number | null)[]): Guess | null {
  const known = values.flatMap((value, index) =>
    value === null ? [] : [{ value, weight: YEAR_WEIGHT ** index }],
  );
  if (known.length === 0) return null;
  const all = known.map(({ value }) => value);
  return {
    value: sum(known.map(({ value, weight }) => value * weight)) / sum(known.map((k) => k.weight)),
    range: known.length === 1 ? null : [Math.min(...all), Math.max(...all)],
  };
}

const plain = (text: string) =>
  ` ${text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

/** The same company: by its own name, or because the challenge carries it. */
function isOf(challenge: PastYear["challenges"][number], enterprise: string) {
  const name = plain(enterprise);
  if (name.trim().length < 2) return false;
  return challenge.enterprise === null
    ? plain(challenge.name).includes(name)
    : plain(challenge.enterprise) === name;
}

/** The share at a place between the most chosen challenge (0) and the least chosen one (1). */
function shareAt(year: PastYear, place: number): number | null {
  if (year.projects === 0 || year.challenges.length === 0) return null;
  const teams = year.challenges.map((challenge) => challenge.teams).sort((a, b) => b - a);
  const at = limit(place * teams.length - 0.5, 0, teams.length - 1);
  const low = teams[Math.floor(at)] ?? 0;
  const high = teams[Math.ceil(at)] ?? low;
  return (low + (high - low) * (at - Math.floor(at))) / year.projects;
}

function projectsGuess(years: PastYear[], people: number | null): Guess | null {
  const perPerson = years.map((year) =>
    people !== null && year.people && people >= year.people * PEOPLE_KNOWN_FROM
      ? (year.projects / year.people) * people
      : null,
  );
  const guess =
    weigh(perPerson) ?? weigh(years.map((year) => (year.projects > 0 ? year.projects : null)));
  if (!guess) return null;
  // Nobody can tell 87 projects from 90 a month before.
  return {
    value: Math.max(1, guess.value < ROUND_TO ? guess.value : roundTo(guess.value, Math.round)),
    range: guess.range && [roundTo(guess.range[0], Math.floor), roundTo(guess.range[1], Math.ceil)],
  };
}

const roundTo = (value: number, round: (value: number) => number) =>
  round(value / ROUND_TO) * ROUND_TO;

/** Null without years. `people`: accepted or confirmed in this edition. */
export function guessJudging(
  past: PastYear[],
  now: { people: number | null; projects: number; queues: GuessQueue[] },
): JudgingGuess | null {
  const years = [...past].sort((a, b) => b.year - a.year);
  const projects = projectsGuess(years, now.people);
  if (!projects) return null;
  const queues = now.queues.filter((queue) => !queue.mandatory);
  const ofCompany = (year: PastYear, queue: GuessQueue) =>
    year.challenges.filter((challenge) => isOf(challenge, queue.enterpriseName));
  const strangers = queues.filter((queue) => years.every((year) => !ofCompany(year, queue).length));
  const inOrder = [...strangers].sort((a, b) => b.teams - a.teams);
  const placeOf = (queue: GuessQueue) =>
    now.projects < ORDER_KNOWN_FROM ? 0.5 : (inOrder.indexOf(queue) + 0.5) / inOrder.length;
  const shares = queues.flatMap((queue): [number, Guess][] => {
    const share = weigh(
      years.map((year) => {
        if (strangers.includes(queue)) return shareAt(year, placeOf(queue));
        const own = ofCompany(year, queue);
        if (own.length === 0 || year.projects === 0) return null;
        return mean(own.map((challenge) => challenge.teams)) / year.projects;
      }),
    );
    return share ? [[queue.id, share]] : [];
  });
  const byChallenges = new Map<number, number>();
  years.forEach((year, index) => {
    for (const [challenges, teams] of year.byChallenges)
      byChallenges.set(
        challenges,
        (byChallenges.get(challenges) ?? 0) + (teams / year.projects) * YEAR_WEIGHT ** index,
      );
  });
  return {
    years: years.map((year) => year.year),
    projects,
    shares: new Map(shares),
    middleShare: weigh(years.map((year) => shareAt(year, 0.5)))?.value ?? 0,
    peoplePerTeam: weigh(years.map((year) => year.peoplePerTeam))?.value ?? null,
    sharedProjects:
      weigh(years.map((year) => (year.projects > 0 ? year.sharedProjects / year.projects : null)))
        ?.value ?? 0,
    byChallenges: [...byChallenges].sort(([a], [b]) => a - b),
  };
}

/** The real teams of a queue, and the share of the projects still to come. */
export function expectedTeams(
  share: Guess,
  real: { teams: number; projects: number },
  projects: number,
): Guess {
  const teams = (part: number) =>
    real.teams + Math.round(Math.max(0, projects - real.projects) * part);
  return {
    value: teams(share.value),
    range: share.range && [teams(share.range[0]), teams(share.range[1])],
  };
}

/** The totals of an earlier edition of this installation. */
export function yearOfEdition(year: number, shape: PastEditionShape): PastYear {
  const others = shape.queues.filter((queue) => !queue.mandatory);
  const entered = new Map(shape.teams.map(({ id }) => [id, 0]));
  for (const { toPlace } of others)
    for (const id of toPlace) entered.set(id, (entered.get(id) ?? 0) + 1);
  return {
    year,
    projects: shape.projects,
    people: shape.people,
    peoplePerTeam: shape.peoplePerTeam,
    challenges: others.map(({ name, enterpriseName, toPlace }) => ({
      name,
      enterprise: enterpriseName,
      teams: toPlace.length,
    })),
    sharedProjects: new Set(shape.sharedPeople.flat()).size,
    byChallenges: countEach([...entered.values()]),
  };
}

/** How many times each number appears. */
export function countEach(values: number[]): [number, number][] {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a - b);
}
