/** H12, H16, H61: names of one catalog that look like the same value. */

export interface CatalogValue {
  id: number;
  name: string;
}

interface Word {
  text: string;
  dotted: boolean;
}

interface ParsedName {
  id: number;
  words: Word[];
  compact: string;
  acronym: string | null;
  initials: Set<string>;
}

// "Grado en Física" and "Física" name the same degree, so its label counts as a joining word.
const JOINING_WORDS = new Set(
  "a al and da das de degree del do dos e el en for grado grao i in la las los o of os the y".split(
    " ",
  ),
);
const UNIVERSITY = /^uni(v(ersi\p{L}*)?)?$/u;
const MIN_TYPO_LENGTH = 6;
const MIN_ABBREVIATION_LENGTH = 3;
const MAX_ACRONYM_LENGTH = 8;

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "");
const joined = (words: readonly Word[]) => words.map((word) => word.text).join("");
const initialsOf = (words: readonly Word[]) => words.map((word) => word.text[0]).join("");

function readWords(name: string): Word[] {
  const words = [
    ...plain(name)
      .toLowerCase()
      .matchAll(/([\p{L}\p{N}+#]+)(\.(?![\p{L}\p{N}]))?/gu),
  ].map(([, text = "", dot]) => ({
    text: UNIVERSITY.test(text) ? "universidad" : text,
    dotted: Boolean(dot),
  }));
  const spelledAcronym = words.length > 1 && words.every((word) => word.text.length === 1);
  return spelledAcronym ? [{ text: joined(words), dotted: false }] : words;
}

function withoutJoining(words: Word[]): Word[] {
  const meaningful = words.filter((word) => !JOINING_WORDS.has(word.text));
  return meaningful.length > 0 ? meaningful : words;
}

function readInitials(words: Word[]): Set<string> {
  const meaningful = withoutJoining(words);
  return new Set(meaningful.length < 2 ? [] : [initialsOf(words), initialsOf(meaningful)]);
}

function readAcronym(name: string, words: Word[]): string | null {
  const [only] = words;
  if (!only || words.length > 1 || only.text.length > MAX_ACRONYM_LENGTH) return null;
  // Two lowercase letters are more often a word, such as "go".
  const shouted = plain(name).replace(/[^\p{L}]/gu, "");
  if (only.text.length < 2 || (only.text.length === 2 && shouted !== shouted.toUpperCase()))
    return null;
  return only.text;
}

function parseName({ id, name }: CatalogValue): ParsedName {
  const all = readWords(name);
  // "Universidade da Coruña (UDC)" carries its own acronym.
  const own = all.findIndex((word, index) =>
    readInitials(all.filter((_, other) => other !== index)).has(word.text),
  );
  const words = own === -1 ? all : all.filter((_, index) => index !== own);
  const meaningful = withoutJoining(words);
  return {
    id,
    words: meaningful,
    compact: joined(meaningful),
    acronym: readAcronym(name, words),
    initials: readInitials(words),
  };
}

/** One letter added, missing, changed or swapped with the next one. */
function oneEditApart(a: string, b: string): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length - short.length > 1) return false;
  let at = 0;
  while (at < short.length && short[at] === long[at]) at++;
  if (short.length < long.length) return short.slice(at) === long.slice(at + 1);
  if (short.slice(at + 1) === long.slice(at + 1)) return true;
  return (
    short[at] === long[at + 1] &&
    short[at + 1] === long[at] &&
    short.slice(at + 2) === long.slice(at + 2)
  );
}

function abbreviates(short: Word, long: Word, severalWords: boolean): boolean {
  if (short.text.length >= long.text.length || !long.text.startsWith(short.text)) return false;
  // Alone and without a dot it is another word: "Java" and "JavaScript".
  return short.dotted || (severalWords && short.text.length >= MIN_ABBREVIATION_LENGTH);
}

function sameWord(a: Word, b: Word, severalWords: boolean): boolean {
  if (a.text === b.text) return true;
  if (a.text[0] !== b.text[0]) return false;
  const similar =
    abbreviates(a, b, severalWords) ||
    abbreviates(b, a, severalWords) ||
    (Math.max(a.text.length, b.text.length) >= MIN_TYPO_LENGTH &&
      (oneEditApart(a.text, b.text) || `${a.text}es` === b.text || a.text === `${b.text}es`));
  return similar && !/\p{N}/u.test(a.text + b.text);
}

function sameSpelling(a: ParsedName, b: ParsedName): boolean {
  const left = [...b.words];
  const severalWords = a.words.length > 1;
  return a.words.every((word) => {
    const exact = left.findIndex((other) => other.text === word.text);
    const found =
      exact === -1 ? left.findIndex((other) => sameWord(word, other, severalWords)) : exact;
    if (found === -1) return false;
    left.splice(found, 1);
    return true;
  });
}

function bucketBy<T>(items: readonly T[], keyOf: (item: T) => string): T[][] {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }
  return [...buckets.values()];
}

/** Clusters that never bring together two values someone said are different. */
class Clusters {
  private readonly clusterOf = new Map<number, ParsedName[]>();
  private readonly different = new Map<number, Set<number>>();

  constructor(names: readonly ParsedName[], dismissed: readonly (readonly [number, number])[]) {
    for (const name of names) this.clusterOf.set(name.id, [name]);
    for (const [a, b] of dismissed) {
      this.different.set(a, (this.different.get(a) ?? new Set()).add(b));
      this.different.set(b, (this.different.get(b) ?? new Set()).add(a));
    }
  }

  canJoin(a: readonly ParsedName[], b: readonly ParsedName[]): boolean {
    return !a.some(({ id }) => {
      const others = this.different.get(id);
      return others !== undefined && b.some((other) => others.has(other.id));
    });
  }

  join(a: ParsedName, b: ParsedName): void {
    const first = this.clusterOf.get(a.id) ?? [a];
    const second = this.clusterOf.get(b.id) ?? [b];
    if (first === second || !this.canJoin(first, second)) return;
    first.push(...second);
    for (const name of second) this.clusterOf.set(name.id, first);
  }

  all(): ParsedName[][] {
    return [...new Set(this.clusterOf.values())];
  }
}

/** An acronym can stand for several names, so it is suggested once with each of them. */
function withAcronyms(clusters: Clusters): ParsedName[][] {
  const all = clusters.all();
  const byInitials = new Map<string, Set<ParsedName[]>>();
  for (const cluster of all)
    for (const name of cluster)
      for (const initials of name.initials)
        byInitials.set(initials, (byInitials.get(initials) ?? new Set()).add(cluster));

  const covered = new Set<ParsedName[]>();
  const groups: ParsedName[][] = [];
  for (const cluster of all) {
    const meanings = new Set(
      cluster.flatMap(({ acronym }) => [...((acronym && byInitials.get(acronym)) || [])]),
    );
    for (const meaning of meanings) {
      if (meaning === cluster || !clusters.canJoin(cluster, meaning)) continue;
      groups.push([...cluster, ...meaning]);
      covered.add(cluster).add(meaning);
    }
  }
  return [...groups, ...all.filter((cluster) => cluster.length > 1 && !covered.has(cluster))];
}

/** Groups of ids, in the order of `values`. `dismissed` are pairs already said to be different. */
export function findDuplicateNames(
  values: readonly CatalogValue[],
  dismissed: readonly (readonly [number, number])[] = [],
): number[][] {
  const names = values.map(parseName).filter((name) => name.compact.length > 0);
  const clusters = new Clusters(names, dismissed);
  for (const [first, ...others] of bucketBy(names, (name) => name.compact))
    for (const other of others) clusters.join(first as ParsedName, other);
  // Equal words start with the same letter, so only names with the same initials are compared.
  const sameInitials = bucketBy(names, (name) =>
    [...initialsOf(name.words)].sort((a, b) => a.localeCompare(b)).join(""),
  );
  for (const bucket of sameInitials)
    for (const [index, name] of bucket.entries())
      for (const other of bucket.slice(index + 1))
        if (sameSpelling(name, other)) clusters.join(name, other);

  const position = new Map(values.map((value, index) => [value.id, index]));
  const order = (id: number | undefined) => position.get(id ?? 0) ?? 0;
  return withAcronyms(clusters)
    .map((group) => group.map((name) => name.id).sort((a, b) => order(a) - order(b)))
    .sort((a, b) => order(a[0]) - order(b[0]) || order(a[1]) - order(b[1]));
}
