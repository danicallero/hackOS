import { createHash } from "node:crypto";
import type { Language } from "@hackos/shared/locale";
import type { LocalizedValues } from "@hackos/shared/translation";
import { filledLanguages, TRANSLATION_SOURCE_ORDER } from "@hackos/shared/translation";
import type { Queryable } from "../../db/pool.js";

export type PairOrigin = "machine" | "staff" | "sponsor";

export interface MemoryPair {
  source: Language;
  sourceText: string;
  target: Language;
  targetText: string;
  origin: PairOrigin;
  isWhole: boolean;
}

// Forms trim on save, so surrounding space must not make a stored text look different.
export function textHash(text: string): string {
  return createHash("sha256").update(text.trim().replaceAll("\r\n", "\n")).digest("hex");
}

/** A person's wording outlives the machine's for the same pair. */
export async function rememberPairs(db: Queryable, pairs: MemoryPair[]): Promise<void> {
  const rank = { machine: 0, sponsor: 1, staff: 2 } as const satisfies Record<PairOrigin, number>;
  const unique = new Map<string, MemoryPair & { sourceHash: string; targetHash: string }>();
  for (const pair of pairs) {
    if (!pair.sourceText.trim() || !pair.targetText.trim()) continue;
    const sourceHash = textHash(pair.sourceText);
    const targetHash = textHash(pair.targetText);
    const key = [pair.source, pair.target, sourceHash, targetHash].join(":");
    const known = unique.get(key);
    unique.set(key, {
      ...pair,
      origin: known && rank[known.origin] > rank[pair.origin] ? known.origin : pair.origin,
      isWhole: pair.isWhole || known?.isWhole === true,
      sourceHash,
      targetHash,
    });
  }
  if (unique.size === 0) return;
  // One lock order for every writer: two reviews sharing texts must not deadlock.
  const rows = [...unique.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row);
  await db.query(
    `INSERT INTO translation_memory
       (source_language, target_language, source_hash, target_hash, target_text, origin, is_whole)
     SELECT s, t, decode(sh, 'hex'), decode(th, 'hex'), txt, o, w
       FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::boolean[])
         AS pair(s, t, sh, th, txt, o, w)
     ON CONFLICT (source_language, target_language, source_hash, target_hash) DO UPDATE
       SET origin = CASE WHEN translation_memory.origin = 'staff' OR EXCLUDED.origin = 'machine'
                         THEN translation_memory.origin ELSE EXCLUDED.origin END,
           is_whole = translation_memory.is_whole OR EXCLUDED.is_whole
       WHERE (translation_memory.origin <> 'staff' AND EXCLUDED.origin <> 'machine'
              AND translation_memory.origin <> EXCLUDED.origin)
          OR (EXCLUDED.is_whole AND NOT translation_memory.is_whole)`,
    [
      rows.map((row) => row.source),
      rows.map((row) => row.target),
      rows.map((row) => row.sourceHash),
      rows.map((row) => row.targetHash),
      rows.map((row) => row.targetText.trim()),
      rows.map((row) => row.origin),
      rows.map((row) => row.isWhole),
    ],
  );
}

/**
 * Known translations by source hash. Sponsor wording is left out: it must not become a suggestion
 * for the organisation's or another company's texts.
 */
export async function recallTranslations(
  db: Queryable,
  source: Language,
  target: Language,
  hashes: string[],
): Promise<Map<string, string>> {
  if (hashes.length === 0) return new Map();
  const { rows } = await db.query<{ source_hash: string; target_text: string }>(
    `SELECT DISTINCT ON (source_hash) encode(source_hash, 'hex') AS source_hash, target_text
       FROM translation_memory
      WHERE source_language = $1 AND target_language = $2 AND origin <> 'sponsor'
        AND source_hash = ANY(SELECT decode(h, 'hex') FROM unnest($3::text[]) AS h)
      ORDER BY source_hash, (origin = 'staff') DESC, updated_at DESC`,
    [source, target, [...new Set(hashes)]],
  );
  return new Map(rows.map((row) => [row.source_hash, row.target_text]));
}

interface KnownOrigin {
  source: Language;
  hash: string;
}

export interface TextState {
  /** The language to translate from: the first one a person wrote. */
  source: Language | null;
  missing: Language[];
  /** Known translations of a text that has changed since; hand-typed text is never reported. */
  outdated: Language[];
}

/**
 * Challenge, company and judging forms used to save English in the languages left blank. Short
 * texts are often the same on purpose, such as a product name.
 */
function isEnglishCopy(values: LocalizedValues, item: Language): boolean {
  const text = values[item].trim();
  return item !== "en" && text === values.en.trim() && text.split(/\s+/).length > 3;
}

export async function analyzeTexts(db: Queryable, texts: LocalizedValues[]): Promise<TextState[]> {
  const filled = texts.map((values) => filledLanguages(values));
  const lookups = texts.flatMap((values, index) =>
    (filled[index]?.length ?? 0) < 2
      ? []
      : (filled[index] ?? []).map((item) => ({ item, hash: textHash(values[item]) })),
  );
  const origins = new Map<string, KnownOrigin[]>();
  if (lookups.length > 0) {
    const { rows } = await db.query<{
      source_language: Language;
      target_language: Language;
      source_hash: string;
      target_hash: string;
    }>(
      `SELECT DISTINCT m.source_language, m.target_language,
              encode(m.source_hash, 'hex') AS source_hash,
              encode(m.target_hash, 'hex') AS target_hash
         FROM unnest($1::text[], $2::text[]) AS wanted(language, hash)
         JOIN translation_memory m
           ON m.target_language = wanted.language AND m.target_hash = decode(wanted.hash, 'hex')
        WHERE m.is_whole`,
      [lookups.map((lookup) => lookup.item), lookups.map((lookup) => lookup.hash)],
    );
    for (const row of rows) {
      const key = `${row.target_language}:${row.target_hash}`;
      const known = origins.get(key) ?? [];
      known.push({ source: row.source_language, hash: row.source_hash });
      origins.set(key, known);
    }
  }
  return texts.map((values, index) => {
    const languages = filled[index] ?? [];
    const originsOf = (item: Language) => origins.get(`${item}:${textHash(values[item])}`) ?? [];
    const isCurrent = (item: Language) =>
      originsOf(item).some((origin) => origin.hash === textHash(values[origin.source]));
    const copies = languages.filter((item) => isEnglishCopy(values, item) && !isCurrent(item));
    const source =
      languages.find((item) => originsOf(item).length === 0 && !copies.includes(item)) ??
      languages[0] ??
      null;
    return {
      source,
      missing: source ? TRANSLATION_SOURCE_ORDER.filter((item) => !languages.includes(item)) : [],
      outdated: languages.filter((target) => {
        if (target === source) return false;
        if (copies.includes(target)) return true;
        const known = originsOf(target).some((origin) => languages.includes(origin.source));
        return known && !isCurrent(target);
      }),
    };
  });
}
