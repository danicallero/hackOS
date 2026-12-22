import { EDITION_HEADER, type EditionSummary } from "@hackos/shared/editions";

/**
 * `null` means the current edition and sends no header. In memory only: a cold start, sign-in and
 * sign-out all fall back to it.
 */
let viewed: string | null = null;
let epoch = 0;
const listeners = new Set<() => void>();

export function getViewedEdition(): string | null {
  return viewed;
}

/** Bumps whenever the viewed edition is committed, so the tree can remount. */
export function getEditionEpoch(): number {
  return epoch;
}

export function subscribeEdition(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  epoch += 1;
  for (const listener of listeners) listener();
}

/** Select an edition without notifying; call `commitEditionChange` once data followed. */
export function selectViewedEdition(eventKey: string | null): void {
  viewed = eventKey;
}

export function commitEditionChange(): void {
  notify();
}

export function resetViewedEdition(): void {
  if (viewed === null) return;
  viewed = null;
  notify();
}

export function editionHeaders(): Record<string, string> {
  return viewed ? { [EDITION_HEADER]: viewed } : {};
}

export function viewedEditionSummary(
  editions: readonly EditionSummary[],
  viewedKey: string | null,
): EditionSummary | undefined {
  return viewedKey
    ? editions.find((edition) => edition.eventKey === viewedKey)
    : editions.find((edition) => edition.isCurrent);
}
