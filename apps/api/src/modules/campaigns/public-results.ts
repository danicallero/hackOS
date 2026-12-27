import type { CampaignPublicFact } from "@hackos/shared/campaign-render";
import {
  type CampaignTemplateSpec,
  campaignRevealedFacts,
} from "@hackos/shared/campaign-templates";
import type { Queryable } from "../../db/pool.js";
import { publicTeamNames } from "../projects/public-team.js";
import { visibleWinnerRows } from "../projects/winner-publication.js";

type Fields = Readonly<Record<string, string>>;

type PublicWinner = Awaited<ReturnType<typeof visibleWinnerRows>>[number];

/** Words only, so case, accents and punctuation never make a public name look like another. */
const words = (text: string): string =>
  ` ${text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

const saysSomething = (text: string) => words(text).trim() !== "";

/** What joins the last name of a list in Spanish, Galician and English. */
const JOINERS = new Set(["y", "e", "and"]);

function onlyNames(text: string, names: readonly string[]): boolean {
  // Doubled spaces let two names in a row match without sharing the space between them.
  const spaced = (value: string) => words(value).trim().replaceAll(" ", "  ");
  const longestFirst = names
    .filter(saysSomething)
    .map(spaced)
    .sort((left, right) => right.length - left.length);
  const left = longestFirst.reduce(
    (rest, name) => rest.replaceAll(` ${name} `, " "),
    `  ${spaced(text)}  `,
  );
  return left.split(" ").every((word) => word === "" || JOINERS.has(word));
}

async function titlesOf(db: Queryable, winners: readonly PublicWinner[]): Promise<string[]> {
  const { rows } = await db.query<{ title: string }>(
    `SELECT t.title FROM challenges c
       CROSS JOIN LATERAL (
         SELECT c.title UNION ALL SELECT value FROM jsonb_each_text(COALESCE(c.title_i18n, '{}'))
       ) AS t(title)
      WHERE c.id = ANY($1::int[]) AND t.title IS NOT NULL`,
    [winners.map(({ challengeId }) => challengeId)],
  );
  return rows.map(({ title }) => title);
}

async function unpublishedWinnerFields(
  db: Queryable,
  { project = "", prize = "", position }: Fields,
): Promise<string[]> {
  const winners = await visibleWinnerRows(db, null);
  const ofProject = winners.filter(
    ({ repoName }) => saysSomething(project) && words(repoName) === words(project),
  );
  if (ofProject.length === 0) return ["project"];
  const ofPosition = ofProject.filter(({ rank }) => !position || String(rank) === position.trim());
  if (ofPosition.length === 0) return ["position"];
  const titles = await titlesOf(db, ofPosition);
  const isTitled =
    saysSomething(prize) && titles.some((title) => words(title).includes(words(prize)));
  return isTitled ? [] : ["prize"];
}

async function projectsNamed(db: Queryable, name: string): Promise<number[]> {
  const { rows } = await db.query<{ id: number; name: string }>(
    `SELECT id, name FROM repos
      WHERE event_key = current_edition() AND submission_status = 'submitted'
        AND NOT is_test_account`,
  );
  return rows.filter((project) => words(project.name) === words(name)).map(({ id }) => id);
}

/** Whether the result is public is another question: a piece can be made before it is. */
async function unpublishedMemberFields(
  db: Queryable,
  { project = "", members = "" }: Fields,
): Promise<string[]> {
  const names = await publicTeamNames(db, await projectsNamed(db, project));
  return onlyNames(members, names) ? [] : ["members"];
}

const CHECKS: Record<CampaignPublicFact, (db: Queryable, fields: Fields) => Promise<string[]>> = {
  winners: unpublishedWinnerFields,
  "member-names": unpublishedMemberFields,
};

export interface UnpublishedField {
  name: string;
  fact: CampaignPublicFact;
}

/**
 * #1420, H60, H18: the fields of a piece that tell a result or a name an anonymous visitor cannot
 * see right now. It only ever looks at what is public, so its answer never hints at a hidden
 * result: a project that has not won and one whose prize is not published get the same one.
 */
export async function unpublishedFields(
  db: Queryable,
  template: CampaignTemplateSpec,
  fields: Fields,
): Promise<UnpublishedField[]> {
  const found: UnpublishedField[] = [];
  for (const fact of campaignRevealedFacts(template, fields)) {
    const names = await CHECKS[fact](db, fields);
    found.push(...names.map((name) => ({ name, fact })));
  }
  return found;
}
