// Stock phrases of generated text, in es, gl and en (/design-system, Writing, "AI tone").
export const AI_TONE_RE = new RegExp(
  [
    "(?<!\\p{L})(?:crucial(?:es|ly)?|pivotal|seamless(?:ly)?|effortless(?:ly)?|cutting-edge|delve)(?!\\p{L})",
    "(?<!\\p{L})(?:cabe destacar|en el mundo actual|no mundo actual|de vanguardia|de vangarda)(?!\\p{L})",
    "\\b(?:it's|it is|is) not (?:just|only)\\b[^.]*, (?:it's|it is|but)\\b",
    "(?<!\\p{L})no es s[oó]lo(?!\\p{L})[^.]*, (?:es|sino)(?!\\p{L})",
    "(?<!\\p{L})non é só(?!\\p{L})[^.]*, (?:é|senón)(?!\\p{L})",
    "\u2014",
  ].join("|"),
  "iu",
);
