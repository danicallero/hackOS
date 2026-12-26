/**
 * Compares the draw with the order used before it and with a plain shuffle, on invented events.
 *
 *   pnpm --filter @hackos/api exec tsx scripts/simulate-queue-draw.ts [seeds for the fairness check]
 */
import type { JudgingWish } from "@hackos/shared/judging-wish";
import { type DrawInput, type DrawResult, playOrder, withHours } from "@hackos/shared/queue-draw";
import {
  seededDraw as draw,
  gapsBetweenPresentations,
  inventEvent,
  inventedRandom,
  inventMandatoryEvent,
  MANDATORY_SCENARIOS,
  orderBeforeTheDraw,
  plainShuffle,
  SCENARIOS,
  timetableWithoutSkips,
} from "./queue-draw-scenarios.js";

const EVENTS = 20;
/** The weights were tuned on events 1 to 5, so they are judged on others. */
const FIRST_EVENT = 101;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

type Order = Map<number, number[]>;

function measure(input: DrawInput, order: Order, skipResting: boolean) {
  const { summary, timetable } = playOrder(input, order, { skipResting });
  const gaps = gapsBetweenPresentations(input, timetable);
  const planned = gapsBetweenPresentations(input, timetableWithoutSkips(input, order));
  return {
    wishes: (100 * summary.wishes.met) / Math.max(1, summary.wishes.asked),
    clashes: planned.filter((gap) => gap < 0).length,
    tight: summary.tightTeams,
    long: summary.longWaitTeams,
    shortest: Math.min(...gaps),
    longest: Math.max(...gaps),
    finish: Math.max(...summary.queues.map((queue) => queue.finish)),
  };
}

function row(name: string, results: ReturnType<typeof measure>[], extra = "") {
  const average = (key: keyof ReturnType<typeof measure>) =>
    oneDecimal(mean(results.map((result) => result[key])));
  return `| ${name} | ${average("wishes")}% | ${average("clashes")} | ${average("tight")} | ${average("long")} | ${average("shortest")} | ${average("longest")} | ${average("finish")} |${extra}`;
}

/** The queues go faster or slower than planned; the hours each team chose stay. */
const PACES: Record<string, (queueId: number) => number> = {
  "15% faster": () => 0.85,
  "as planned": () => 1,
  "15% slower": () => 1.15,
  "30% slower": () => 1.3,
  "each queue at its own pace": (queueId) => [0.85, 1.3, 1, 1.15][queueId % 4]!,
};

function atPace(input: DrawInput, pace: (queueId: number) => number): DrawInput {
  return {
    ...input,
    queues: input.queues.map((queue) => ({
      ...queue,
      cycleMinutes: queue.cycleMinutes * pace(queue.id),
    })),
  };
}

const CASES: [string, (seed: number) => DrawInput][] = [
  ...Object.entries(SCENARIOS).map(([name, shape]): [string, (seed: number) => DrawInput] => [
    name,
    (seed) => inventEvent(shape, seed),
  ]),
  ...Object.entries(MANDATORY_SCENARIOS).map(
    ([name, shape]): [string, (seed: number) => DrawInput] => [
      name,
      (seed) => inventMandatoryEvent(shape, seed),
    ],
  ),
];

for (const [name, invent] of CASES) {
  const events = Array.from({ length: EVENTS }, (_, index) => invent(FIRST_EVENT + index));
  const started = performance.now();
  const drawn: DrawResult[] = events.map((event, index) => draw(event, `event ${index}`));
  const took = (performance.now() - started) / EVENTS;
  console.log(`\n**${name}** (draw in ${Math.round(took)} ms)\n`);
  const orders: [string, (event: DrawInput, index: number) => Order][] = [
    ["Before", (event) => orderBeforeTheDraw(event)],
    ["Plain shuffle", (event, index) => plainShuffle(event, index + 1)],
    ["Draw", (_event, index) => drawn[index]!.order],
  ];
  for (const skipResting of [true, false]) {
    console.log(
      skipResting
        ? "Calls pass over a resting team, as they do now:\n"
        : "\nWithout that rule, to see what the order alone does:\n",
    );
    console.log(
      "| Order | Wishes met | Clashes planned | Teams with a tight gap | Teams waiting over 90 min | Shortest gap | Longest gap | Finish |",
    );
    console.log("|---|---|---|---|---|---|---|---|");
    for (const [pace, factor] of Object.entries(PACES))
      for (const [label, order] of orders)
        console.log(
          row(
            `${label}, ${pace}`,
            events.map((event, index) =>
              measure(atPace(event, factor), order(event, index), skipResting),
            ),
          ),
        );
  }
}

const seeds = Number(process.argv[2] ?? 0);

/** One queue, one challenge per team: the teams with the same wish deserve the same chance. */
function checkChance(name: string, wishOfTeam: (id: number) => JudgingWish) {
  const teams = Array.from({ length: 60 }, (_, index) => ({
    id: index + 1,
    wish: wishOfTeam(index + 1),
  }));
  // The draw never receives the submission date, so any fixed order that is not the id will do.
  const random = inventedRandom(7);
  const submitted = new Map(teams.map((team) => [team.id, random()]));
  const toPlace = teams.map((team) => team.id);
  const turn = { rooms: 1, cycleMinutes: 5, preparationMinutes: 2, placed: [] };
  const event = withHours({
    queues: [{ id: 1, ...turn, toPlace }],
    teams,
    sharedPeople: [],
    handoffMinutes: 5,
  });
  const met = new Map(toPlace.map((id) => [id, 0]));
  const places = new Map(toPlace.map((id) => [id, 0]));
  const third: Record<JudgingWish, number> = { early: 0, no_preference: 0, middle: 1, late: 2 };
  for (let seed = 0; seed < seeds; seed += 1) {
    for (const [place, id] of draw(event, `${name} ${seed}`).order.get(1)!.entries()) {
      places.set(id, places.get(id)! + (place + 1) / seeds);
      if (Math.floor(place / 20) === third[teams[id - 1]!.wish]) met.set(id, met.get(id)! + 1);
    }
  }
  console.log(`\n**${name}, ${seeds} seeds**\n`);
  console.log(
    "| Teams that ask for | Teams | Chance of the time they asked for | Spread between teams | Spread by pure chance | Mean place, first half by id | Second half by id | First half by submission | Second half by submission |",
  );
  console.log("|---|---|---|---|---|---|---|---|---|");
  for (const wish of ["early", "middle", "late", "no_preference"] as const) {
    const ids = toPlace.filter((id) => teams[id - 1]!.wish === wish);
    if (ids.length === 0) continue;
    const share = ids.map((id) => (100 * met.get(id)!) / seeds);
    const average = mean(share);
    const spread = Math.sqrt(mean(share.map((value) => (value - average) ** 2)));
    const pure = Math.sqrt((average * (100 - average)) / seeds);
    const half = (sorted: number[], part: 0 | 1) => {
      const middle = Math.ceil(sorted.length / 2);
      const members = part === 0 ? sorted.slice(0, middle) : sorted.slice(middle);
      return oneDecimal(mean(members.map((id) => places.get(id)!)));
    };
    const byDate = [...ids].sort((a, b) => submitted.get(a)! - submitted.get(b)!);
    const label = wish === "no_preference" ? "nothing (chance of the first third)" : wish;
    console.log(
      `| ${label} | ${ids.length} | ${oneDecimal(Math.min(...share))}% to ${oneDecimal(Math.max(...share))}%, mean ${oneDecimal(average)}% | ${oneDecimal(spread)} | ${oneDecimal(pure)} | ${half(ids, 0)} | ${half(ids, 1)} | ${half(byDate, 0)} | ${half(byDate, 1)} |`,
    );
  }
}

if (seeds > 0) {
  checkChance("60 teams, all ask for early", () => "early");
  checkChance("60 teams, half early, a quarter late, a quarter nothing", (id) =>
    id % 4 === 0 ? "late" : id % 4 === 1 ? "no_preference" : "early",
  );
}
