/** A re-appearance this soon is the same one: a search flickering as it is typed. */
const SAME_APPEARANCE_MS = 2000;

/**
 * Which variant of a drawing to show (H55): the next one each time it appears,
 * so never the same twice in a row. `load` and `save` keep the turn across
 * reloads.
 */
export function createArtRotation(
  load: (key: string) => string | null,
  save: (key: string, value: string) => void,
  now: () => number = Date.now,
) {
  const released = new Map<string, number>();
  const mounted = new Map<string, number>();
  const turns = new Map<string, string>();
  // Browsers with blocked storage and a locked device keychain throw on access;
  // the turn is then kept for as long as the app stays open.
  const read = (key: string) => {
    try {
      return load(key) ?? turns.get(key) ?? null;
    } catch {
      return turns.get(key) ?? null;
    }
  };
  const write = (key: string, value: string) => {
    turns.set(key, value);
    try {
      save(key, value);
    } catch {
      return;
    }
  };
  return {
    /** Call when the drawing appears; the result holds while it stays mounted. */
    acquire(key: string, count: number): number {
      const stored = read(key);
      const last = stored === null ? -1 : Number(stored);
      const open = mounted.get(key) ?? 0;
      mounted.set(key, open + 1);
      const continued =
        open > 0 || now() - (released.get(key) ?? Number.NEGATIVE_INFINITY) < SAME_APPEARANCE_MS;
      if (continued && last >= 0) return last % count;
      const next = (last + 1) % count;
      write(key, String(next));
      return next;
    },
    release(key: string): void {
      mounted.set(key, Math.max(0, (mounted.get(key) ?? 0) - 1));
      released.set(key, now());
    },
  };
}
