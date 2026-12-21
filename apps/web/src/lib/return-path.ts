/**
 * H1-H5, H9-H10, #188: auth flows may only redirect to same-origin paths. `//host` is
 * rejected because browsers resolve it as absolute.
 */
function isSafeReturnPath(candidate: string | null | undefined): candidate is string {
  return (
    !!candidate &&
    candidate.startsWith("/") &&
    !candidate.startsWith("//") &&
    !/[\\\p{Cc}]/u.test(candidate)
  );
}

export function safeReturnPath(candidate: string | null | undefined, fallback = "/event"): string {
  if (isSafeReturnPath(candidate)) return candidate;
  return fallback;
}

export function withReturnPath(href: string, next: string | null | undefined): string {
  if (!isSafeReturnPath(next)) return href;
  const separator = href.includes("?") ? "&" : "?";
  return `${href}${separator}next=${encodeURIComponent(next)}`;
}
