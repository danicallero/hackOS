import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/csv";
import { challengesColumn, readProjectsTable, totalsOf, yearOfFile } from "./projects-file";

const read = (text: string, column?: number) => {
  const table = readProjectsTable(text);
  const at = column ?? (table && challengesColumn(table));
  return table && at !== null && at !== undefined ? totalsOf(table, at) : null;
};

/** H29: an invented export, with the kind of columns and mess a real one has. */
const HEADER =
  "Project Title,Project Status,Project Created At,Opt-In Prizes,Submitter Email,Team Member 1 Email";
const file = (...rows: string[]) => [HEADER, ...rows].join("\r\n");
const EXPORT = file(
  'One,Submitted,02/20/2025 10:00,"Best overall, Solar, wind and tide",ann@example.org,bo@example.org',
  '"Two, too",Submitted,02/20/2025 11:00,"Solar, wind and tide, Best game",ann@example.org,BO@example.org',
  '"Three\nlines",Submitted,02/21/2025 09:00,Best overall,cy@example.org,',
  "Four,Submitted,02/21/2025 09:30,,di@example.org,",
  "Never sent,Draft,02/21/2025 09:30,Best game,eve@example.org,",
);

describe("parseCsv", () => {
  it("reads quotes, commas and line breaks inside a field, and semicolons", () => {
    expect(parseCsv('a,b\r\n"x, ""y""","1\n2"\r\n')).toEqual([
      ["a", "b"],
      ['x, "y"', "1\n2"],
    ]);
    expect(parseCsv("\uFEFFa;b\n1,5;2")).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ]);
  });
});

describe("the projects of another year (H29)", () => {
  const totals = read(EXPORT);

  it("counts submitted projects, prizes with commas, people and shared projects", () => {
    expect(totals).toMatchObject({
      year: 2025,
      peoplePerTeam: 1.5,
      sharedProjects: 2,
      prizes: [
        { name: "Best overall", teams: 2 },
        { name: "Solar, wind and tide", teams: 2 },
        { name: "Best game", teams: 1 },
      ],
    });
  });

  it("keeps no name, e-mail or title in what is stored", () => {
    if (!totals) throw new Error("not read");
    const year = yearOfFile(totals, 2025, new Set([0]));
    expect(year).toEqual({
      year: 2025,
      projects: 4,
      people: null,
      peoplePerTeam: 1.5,
      sharedProjects: 2,
      challenges: [
        { name: "Solar, wind and tide", enterprise: null, teams: 2 },
        { name: "Best game", enterprise: null, teams: 1 },
      ],
      byChallenges: [
        [0, 2],
        [1, 1],
        [2, 1],
      ],
    });
    expect(JSON.stringify([totals, year])).not.toMatch(/example|ann|Three|Never/i);
  });

  it("lets the organiser say which column has the challenges", () => {
    const text = "Equipo;Categorías;Estado\nA;Sol, Mar;Entregado\nB;Mar;Entregado\nC;Sol;Borrador";
    const table = readProjectsTable(text);
    expect(table && challengesColumn(table)).toBeNull();
    expect(read(text, 1)).toMatchObject({
      year: null,
      peoplePerTeam: null,
      sharedProjects: 0,
      prizes: [
        { name: "Mar", teams: 2 },
        { name: "Sol", teams: 1 },
      ],
    });
  });

  it("refuses a file without rows", () => {
    expect(readProjectsTable("")).toBeNull();
    expect(readProjectsTable(HEADER)).toBeNull();
  });
});
