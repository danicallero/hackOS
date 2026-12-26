import { countEach, type PastYear } from "@hackos/shared/judging-guess";
import { parseCsv } from "@/lib/csv";

/**
 * H29: reads the project export of Devpost in the browser. Names, e-mails and titles are only
 * looked at here to count; what comes out are totals.
 */

export interface DevpostTotals {
  /** When most of its projects were created. */
  year: number | null;
  prizes: { name: string; teams: number }[];
  peoplePerTeam: number | null;
  sharedProjects: number;
  /** For each project, the prizes it entered, by their place in the list. */
  entries: number[][];
}

const mostCommon = (values: number[]) =>
  countEach(values).sort(([, a], [, b]) => b - a)[0]?.[0] ?? null;

/**
 * Prizes come in one cell, separated by commas, and a name may have commas too. Two pieces that
 * always come together, the second in lower case, are one name.
 */
function prizesOf(cells: string[]): string[][] {
  const lists = cells.map((cell) =>
    cell
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean),
  );
  const times = new Map(countEachText(lists.flat()));
  const together = new Map(
    countEachText(lists.flatMap((list) => list.slice(1).map((name, at) => `${list[at]}, ${name}`))),
  );
  return lists.map((list) => {
    const names: string[] = [];
    let before = "";
    for (const name of list) {
      const joint = together.get(`${before}, ${name}`);
      const isTail =
        /^\p{Ll}/u.test(name) && joint === times.get(before) && joint === times.get(name);
      if (isTail && names.length > 0) names.push(`${names.pop()}, ${name}`);
      else names.push(name);
      before = name;
    }
    return [...new Set(names)];
  });
}

function countEachText(values: string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts];
}

/** Null when it is not that export. */
export function readDevpostFile(text: string): DevpostTotals | null {
  const [header = [], ...rows] = parseCsv(text);
  const column = (name: RegExp) => header.findIndex((title) => name.test(title));
  const prizeColumn = column(/opt.?in.*prize|prize|premio/i);
  if (prizeColumn === -1) return null;
  const statusColumn = column(/project status|^status$|estado/i);
  const createdColumn = column(/created|creado/i);
  const emailColumns = header.flatMap((title, at) => (/e-?mail|correo/i.test(title) ? [at] : []));
  const projects = rows.filter((row) => !/draft|borrador/i.test(row[statusColumn] ?? ""));
  if (projects.length === 0) return null;

  const lists = prizesOf(projects.map((row) => row[prizeColumn] ?? ""));
  const prizes = countEachText(lists.flat())
    .map(([name, teams]) => ({ name, teams }))
    .sort((a, b) => b.teams - a.teams);
  const placeOf = new Map(prizes.map(({ name }, at) => [name, at]));

  const people = projects.map(
    (row) =>
      new Set(
        emailColumns
          .flatMap((at) => (row[at] ?? "").split(/[,;\s]+/))
          .map((email) => email.trim().toLowerCase())
          .filter((email) => email.includes("@")),
      ),
  );
  const projectsOf = new Map(countEachText(people.flatMap((team) => [...team])));
  const teams = people.filter((team) => team.size > 0);
  return {
    year: mostCommon(
      projects.flatMap((row) => {
        const year = /\b(20\d\d)\b/.exec(row[createdColumn] ?? "")?.[1];
        return year ? [Number(year)] : [];
      }),
    ),
    prizes,
    peoplePerTeam:
      teams.length > 0 ? teams.reduce((sum, team) => sum + team.size, 0) / teams.length : null,
    sharedProjects: people.filter((team) =>
      [...team].some((email) => (projectsOf.get(email) ?? 0) > 1),
    ).length,
    entries: lists.map((list) => list.flatMap((name) => placeOf.get(name) ?? [])),
  };
}

/** `general`: the prizes judged with every project, ticked or not. */
export function yearOfFile(
  { prizes, peoplePerTeam, sharedProjects, entries }: DevpostTotals,
  year: number,
  general: ReadonlySet<number>,
): PastYear {
  return {
    year,
    projects: entries.length,
    people: null,
    peoplePerTeam,
    challenges: prizes.flatMap(({ name, teams }, at) =>
      general.has(at) ? [] : [{ name, enterprise: null, teams }],
    ),
    sharedProjects,
    byChallenges: countEach(entries.map((own) => own.filter((at) => !general.has(at)).length)),
  };
}
