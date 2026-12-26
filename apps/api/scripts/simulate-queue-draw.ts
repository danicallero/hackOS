/**
 * Compares the draw with the order used before it and with a plain shuffle, on invented events.
 *
 *   pnpm --filter @hackos/api exec tsx scripts/simulate-queue-draw.ts [seeds for the fairness check]
 */
import {
  type DrawInput,
  type DrawResult,
  draw,
  playOrder,
} from "../src/modules/queue/draw-engine.js";
import {
  gapsBetweenPresentations,
  inventEvent,
  orderBeforeTheDraw,
  plainShuffle,
  SCENARIOS,
  timetableWithoutSkips,
} from "./queue-draw-scenarios.js";

const EVENTS = 5;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const oneDecimal = (value: number) => Math.round(value * 10) / 10;

type Order = Map<number, number[]>;

function measure(input: DrawInput, order: Order) {
  const { summary, timetable } = playOrder(input, order);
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

function slower(input: DrawInput): DrawInput {
  return {
    ...input,
    queues: input.queues.map((queue) => ({ ...queue, cycleMinutes: queue.cycleMinutes * 1.3 })),
  };
}

for (const [name, shape] of Object.entries(SCENARIOS)) {
  const events = Array.from({ length: EVENTS }, (_, index) => inventEvent(shape, index + 1));
  const started = performance.now();
  const drawn: DrawResult[] = events.map((event, index) => draw(event, `event ${index}`));
  const took = (performance.now() - started) / EVENTS;
  console.log(`\n**${name}** (draw in ${Math.round(took)} ms)\n`);
  console.log(
    "| Order | Wishes met | Clashes planned | Teams with a tight gap | Teams waiting over 90 min | Shortest gap | Longest gap | Finish |",
  );
  console.log("|---|---|---|---|---|---|---|---|");
  const orders: [string, (event: DrawInput, index: number) => Order][] = [
    ["Before", (event) => orderBeforeTheDraw(event)],
    ["Plain shuffle", (event, index) => plainShuffle(event, index + 1)],
    ["Draw", (_event, index) => drawn[index]!.order],
  ];
  for (const [label, order] of orders)
    console.log(
      row(
        label,
        events.map((event, index) => measure(event, order(event, index))),
      ),
    );
  for (const [label, order] of orders)
    console.log(
      row(
        `${label}, 30% slower`,
        events.map((event, index) => measure(slower(event), order(event, index))),
      ),
    );
}

const seeds = Number(process.argv[2] ?? 0);
if (seeds > 0) {
  /** Every team wants the same and has one challenge, so all of them deserve the same chance. */
  const teams = Array.from({ length: 60 }, (_, index) => ({
    id: index + 1,
    wish: "early" as const,
  }));
  const event: DrawInput = {
    queues: [
      {
        id: 1,
        rooms: 1,
        cycleMinutes: 5,
        preparationMinutes: 2,
        placed: [],
        toPlace: teams.map((team) => team.id),
      },
    ],
    teams,
    sharedPeople: [],
    handoffMinutes: 5,
    window: null,
  };
  const wins = teams.map(() => 0);
  const places = teams.map(() => 0);
  for (let seed = 0; seed < seeds; seed += 1) {
    const { order, timetable } = draw(event, `fairness ${seed}`);
    for (const [place, id] of order.get(1)!.entries()) places[id - 1]! += place + 1;
    for (const turn of timetable.get(1)!) if (turn.end <= 100) wins[turn.teamId - 1]! += 1;
  }
  const share = wins.map((won) => (100 * won) / seeds);
  const deviation = Math.sqrt(mean(share.map((value) => (value - mean(share)) ** 2)));
  const expected = 100 * Math.sqrt((mean(share) / 100) * (1 - mean(share) / 100) * (1 / seeds));
  const meanPlace = places.map((sum) => sum / seeds);
  const middle = mean(meanPlace);
  const ids = teams.map((team) => team.id);
  const correlation =
    mean(ids.map((id, index) => (id - mean(ids)) * (meanPlace[index]! - middle))) /
    Math.sqrt(
      mean(ids.map((id) => (id - mean(ids)) ** 2)) *
        mean(meanPlace.map((place) => (place - middle) ** 2)),
    );
  console.log(`\n**60 teams want the first third, ${seeds} seeds**\n`);
  console.log(
    `Chance of getting it: ${oneDecimal(Math.min(...share))}% to ${oneDecimal(Math.max(...share))}%, mean ${oneDecimal(mean(share))}%.`,
  );
  console.log(
    `Spread between teams: ${oneDecimal(deviation)} points; pure chance gives ${oneDecimal(expected)}.`,
  );
  console.log(
    `First half by id: ${oneDecimal(mean(share.slice(0, 30)))}%, second half: ${oneDecimal(mean(share.slice(30)))}%.`,
  );
  console.log(`Correlation between id and mean place: ${oneDecimal(correlation * 100) / 100}.`);
}
