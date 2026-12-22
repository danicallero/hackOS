import { invalidateAllServerState } from "./server-state";

/**
 * `null` is the current edition and sends no `X-Edition` header (docs/multi-edition-plan.md).
 * The session cookie lets server-rendered pages forward the same choice; sign-in and sign-out reset it.
 */
export const VIEWED_EDITION_COOKIE = "hackos-edition";

function readCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${VIEWED_EDITION_COOKIE}=`));
  const value = match ? decodeURIComponent(match.slice(VIEWED_EDITION_COOKIE.length + 1)) : "";
  return value === "" ? null : value;
}

function writeCookie(eventKey: string | null): void {
  if (typeof document === "undefined") return;
  // biome-ignore lint/suspicious/noDocumentCookie: server-rendered gallery pages forward this edition.
  document.cookie =
    eventKey === null
      ? `${VIEWED_EDITION_COOKIE}=; path=/; max-age=0; samesite=lax`
      : `${VIEWED_EDITION_COOKIE}=${encodeURIComponent(eventKey)}; path=/; samesite=lax`;
}

let viewed: string | null = readCookie();
const listeners = new Set<() => void>();

export function getViewedEdition(): string | null {
  return viewed;
}

export function subscribeViewedEdition(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setViewedEdition(eventKey: string | null): void {
  if (viewed === eventKey) return;
  viewed = eventKey;
  writeCookie(eventKey);
  invalidateAllServerState();
  for (const listener of listeners) listener();
}

/** Identity changes already drop caches, so none are dropped here. */
export function resetViewedEdition(): void {
  viewed = null;
  writeCookie(null);
}
