/** Postgres's default LIKE escape is `\`. */
export function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, "\\$&");
}

export function likeContains(input: string): string {
  return `%${escapeLike(input)}%`;
}

/** Per word, so "ana perez" matches name "Ana" + surname "Pérez". */
export function likeTokens(input: string): string[] {
  return input.split(/\s+/).filter(Boolean).map(likeContains);
}

/** Accent-insensitive; `param` is bound as `text[]`. */
export function matchesAllTokens(expr: string, param: string): string {
  return `unaccent(${expr}) ILIKE ALL (SELECT unaccent(t) FROM unnest(${param}::text[]) t)`;
}
