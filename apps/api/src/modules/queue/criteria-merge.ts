import type { Question } from "@hackos/shared/questions";
import type { Queryable } from "../../db/pool.js";

/**
 * H46: a merged queue group has ONE judging form, because a judge fills exactly one form
 * per called team. The fold is deliberately shallow: two questions are the same when their
 * keys or normalized labels match. Guessing harder would silently drop questions an
 * enterprise wrote on purpose; the admin review step catches near-misses.
 */

function normalizeQuestionText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/(?<![\s.,:;!?¿¡])[\s.,:;!?¿¡]+$/, "")
    .trim();
}

/**
 * Any language matching is enough: the same question translated slightly differently in
 * one language must still merge.
 */
function labelIdentities(question: Question): string[] {
  const label = question.label as Record<string, string> | undefined;
  if (!label) return [];
  return (["en", "es", "gl"] as const)
    .map((lang) => (typeof label[lang] === "string" ? normalizeQuestionText(label[lang]) : ""))
    .filter((text) => text.length > 0)
    .map((text) => `label:${text}`);
}

function uniqueKey(key: string, taken: Set<string>): string {
  if (!taken.has(key)) return key;
  for (let n = 2; ; n++) {
    const candidate = `${key}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export interface MergedPanel {
  questions: Question[];
  duplicatesDropped: number;
  renamedKeys: Array<{ from: string; to: string }>;
}

/** Keys are preserved wherever possible because `attempt_review.scores` is keyed by them. */
export function mergeJudgingPanels(panels: Question[][]): MergedPanel {
  const questions: Question[] = [];
  const takenKeys = new Set<string>();
  const seenIdentities = new Set<string>();
  const renamedKeys: Array<{ from: string; to: string }> = [];
  let duplicatesDropped = 0;

  for (const panel of panels) {
    for (const question of panel) {
      const identities = labelIdentities(question);
      const duplicate = identities.length
        ? identities.some((id) => seenIdentities.has(id))
        : takenKeys.has(question.key);
      if (duplicate) {
        duplicatesDropped++;
        continue;
      }
      const key = uniqueKey(question.key, takenKeys);
      if (key !== question.key) renamedKeys.push({ from: question.key, to: key });
      takenKeys.add(key);
      for (const id of identities) seenIdentities.add(id);
      questions.push(key === question.key ? question : { ...question, key });
    }
  }

  return { questions, duplicatesDropped, renamedKeys };
}

function asQuestions(raw: unknown): Question[] {
  return Array.isArray(raw) ? (raw as Question[]) : [];
}

export async function challengePanels(
  client: Queryable,
  challengeIds: number[],
): Promise<Question[][]> {
  if (challengeIds.length === 0) return [];
  const { rows } = await client.query(
    `SELECT judging_panel_criteria FROM challenges WHERE id = ANY($1::int[]) ORDER BY id ASC`,
    [challengeIds],
  );
  return rows.map((row: { judging_panel_criteria: unknown }) =>
    asQuestions(row.judging_panel_criteria),
  );
}

/** Untyped because pre-H44 panels are bare key strings rather than catalog questions. */
export async function resolveChallengePanel(
  client: Queryable,
  challengeId: number,
): Promise<unknown[]> {
  const { rows } = await client.query(
    `SELECT COALESCE(qg.judging_panel_criteria, c.judging_panel_criteria) AS criteria
       FROM challenges c
       LEFT JOIN queue_group_challenges qgc ON qgc.challenge_id = c.id
       LEFT JOIN queue_groups qg ON qg.id = qgc.queue_group_id
      WHERE c.id = $1`,
    [challengeId],
  );
  const raw = rows[0]?.criteria;
  return Array.isArray(raw) ? raw : [];
}

export const RESOLVED_PANEL_SQL = `COALESCE(
  (SELECT qg.judging_panel_criteria
     FROM queue_group_challenges qgc
     JOIN queue_groups qg ON qg.id = qgc.queue_group_id
    WHERE qgc.challenge_id = c.id),
  c.judging_panel_criteria
)`;

/** H44, H46: a shared queue's own way of scoring wins, like its form. */
export const RESOLVED_SCORING_SQL = `COALESCE(
  (SELECT qg.scoring
     FROM queue_group_challenges qgc
     JOIN queue_groups qg ON qg.id = qgc.queue_group_id
    WHERE qgc.challenge_id = c.id),
  c.scoring
)`;
