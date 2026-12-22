import type { Language } from "@hackos/shared/locale";
import type { TextTranslation, TranslatableText } from "@hackos/shared/translation";
import { pool } from "../../db/pool.js";
import {
  decodeSegment,
  type Part,
  plainRuns,
  type Segment,
  segmentMarkdown,
} from "./markdown-segments.js";
import {
  analyzeTexts,
  type MemoryPair,
  recallTranslations,
  rememberPairs,
  textHash,
} from "./memory.js";
import { emptyTranslation, translateTexts } from "./provider/index.js";

const isSegment = (part: Part): part is Segment => typeof part !== "string";

/** A tagged payload shares no memory entry with a plain text that happens to look like it. */
const segmentSource = (segment: Segment) =>
  segment.format === "html" ? `html:${segment.payload}` : segment.payload;

/** Each distinct segment is sent once, and only if the memory does not know it. */
async function translateSegments(
  segments: Segment[],
  from: Language,
  target: Language,
  detectSource: boolean,
): Promise<Map<string, string>> {
  const distinct = new Map(segments.map((segment) => [segmentSource(segment), segment]));
  const hashes = new Map([...distinct.keys()].map((source) => [source, textHash(source)]));
  const known = await recallTranslations(pool, from, target, [...hashes.values()]);
  const done = new Map<string, string>();
  const unknown: [string, Segment][] = [];
  for (const [source, segment] of distinct) {
    const translated = known.get(hashes.get(source) as string);
    if (translated === undefined) unknown.push([source, segment]);
    else done.set(source, translated);
  }
  const learned: MemoryPair[] = [];
  for (const format of ["text", "html"] as const) {
    const wanted = unknown.filter(([, segment]) => segment.format === format);
    if (wanted.length === 0) continue;
    const answers = await translateTexts(
      wanted.map(([, segment]) => segment.payload),
      detectSource ? "auto" : from,
      target,
      format,
    );
    wanted.forEach(([source, segment], index) => {
      const translated = decodeSegment(segment, answers[index] as string);
      if (translated === null) return;
      done.set(source, translated);
      learned.push({
        source: from,
        sourceText: source,
        target,
        targetText: translated,
        origin: "machine",
        isWhole: false,
      });
    });
  }
  await rememberPairs(pool, learned);
  return done;
}

/** Formatting the provider broke is rebuilt from separate runs, never saved broken. */
function withoutLostMarks(parts: Part[], translated: Map<string, string>): Part[] {
  return parts.flatMap((part) =>
    isSegment(part) && part.format === "html" && !translated.has(segmentSource(part))
      ? plainRuns(part.nodes)
      : [part],
  );
}

export async function translateWhole(
  texts: string[],
  source: Language,
  target: Language,
  detectSource: boolean,
): Promise<string[]> {
  const known = await recallTranslations(pool, source, target, texts.map(textHash));
  let documents = texts.map((text): Part[] => {
    const translated = known.get(textHash(text));
    return translated === undefined ? segmentMarkdown(text) : [translated];
  });
  const translated = await translateSegments(
    documents.flat().filter(isSegment),
    source,
    target,
    detectSource,
  );
  documents = documents.map((parts) => withoutLostMarks(parts, translated));
  const remaining = documents
    .flat()
    .filter(isSegment)
    .filter((segment) => !translated.has(segmentSource(segment)));
  for (const [key, value] of await translateSegments(remaining, source, target, detectSource))
    translated.set(key, value);
  const results = documents.map((parts) =>
    parts
      .map((part) => {
        if (!isSegment(part)) return part;
        const text = translated.get(segmentSource(part));
        if (text === undefined) throw emptyTranslation();
        return text;
      })
      .join(""),
  );
  await rememberPairs(
    pool,
    texts.map((sourceText, index) => ({
      source,
      sourceText,
      target,
      targetText: results[index] as string,
      origin: "machine",
      isWhole: true,
    })),
  );
  return results;
}

/** H50: suggests text for blank and outdated languages; saves nothing in any record. */
export async function suggestTranslations(texts: TranslatableText[]): Promise<TextTranslation[]> {
  const states = await analyzeTexts(
    pool,
    texts.map((text) => text.values),
  );
  const results = texts.map((text, index): TextTranslation => {
    const state = states[index] as (typeof states)[number];
    const source = text.source && text.values[text.source].trim() ? text.source : state.source;
    return {
      key: text.key,
      source,
      missing: state.missing,
      outdated: state.outdated.filter((item) => item !== source),
      suggestions: {},
    };
  });
  const jobs = new Map<string, { index: number; source: Language; target: Language }[]>();
  results.forEach((result, index) => {
    const text = texts[index] as TranslatableText;
    const { source } = result;
    if (!source) return;
    const targets = new Set([...result.missing, ...result.outdated, ...(text.retranslate ?? [])]);
    targets.delete(source);
    for (const target of targets) {
      const key = `${source}:${target}:${text.detectSource === true}`;
      jobs.set(key, [...(jobs.get(key) ?? []), { index, source, target }]);
    }
  });
  await Promise.all(
    [...jobs.values()].map(async (job) => {
      const [{ source, target, index: first }] = job as [(typeof job)[number]];
      const translated = await translateWhole(
        job.map(({ index }) => (texts[index] as TranslatableText).values[source]),
        source,
        target,
        texts[first]?.detectSource === true,
      );
      job.forEach(({ index }, position) => {
        (results[index] as TextTranslation).suggestions[target] = translated[position];
      });
    }),
  );
  return results;
}
