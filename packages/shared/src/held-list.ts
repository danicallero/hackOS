export interface HeldView<T> {
  /** The filter, page or tab in force. A new value releases everything held. */
  scope: string;
  /** The item open in a detail pane or panel. */
  reading?: string | null;
  /**
   * The unfiltered list behind a client-side filter: whatever was shown stays
   * while it is still in here. Without it only read or held items stay.
   */
  source?: readonly T[];
}

/**
 * H50, H55: a filtered list must not lose an item because the person opened it
 * or acted on it. It stays in place until the view is left or the filter
 * changes; only a deletion (`release`, or leaving `source`) removes it.
 */
export class HeldList<T extends object> {
  private scope: string | null = null;
  private shown: readonly T[] = [];
  private readonly held = new Set<string>();
  private readonly values = new Map<string, T>();
  private seen = new WeakSet<object>();

  constructor(private readonly keyOf: (item: T) => string) {}

  /** Keep this item, in the version the action left it in. */
  hold(item: T): void {
    const key = this.keyOf(item);
    this.held.add(key);
    this.values.set(key, item);
  }

  /** A deliberate removal. */
  release(key: string): void {
    this.held.delete(key);
    this.shown = this.shown.filter((item) => this.keyOf(item) !== key);
  }

  view(items: readonly T[], { scope, reading, source }: HeldView<T>): readonly T[] {
    if (scope !== this.scope) {
      this.scope = scope;
      this.shown = [];
      this.held.clear();
      this.values.clear();
      this.seen = new WeakSet();
    }
    const stored = new Set<string>();
    for (const item of source ?? []) {
      stored.add(this.keyOf(item));
      this.remember(item);
    }
    const present = new Set<string>();
    for (const item of items) {
      present.add(this.keyOf(item));
      this.remember(item);
    }
    if (reading != null && this.values.has(reading)) this.held.add(reading);

    const next = [...items];
    this.shown.forEach((previous, index) => {
      const key = this.keyOf(previous);
      if (present.has(key) || !(this.held.has(key) || stored.has(key))) return;
      next.splice(this.anchor(next, index), 0, this.values.get(key) ?? previous);
    });
    const unchanged =
      next.length === this.shown.length && next.every((item, i) => item === this.shown[i]);
    if (!unchanged) this.shown = next;
    return this.shown;
  }

  /** Only data not seen before replaces a held version: a stale response must not undo `hold`. */
  private remember(item: T): void {
    if (this.seen.has(item)) return;
    this.seen.add(item);
    this.values.set(this.keyOf(item), item);
  }

  /** Where the item that was at `index` belongs: after its old predecessor, else before its successor. */
  private anchor(next: readonly T[], index: number): number {
    const at = (item: T) => next.findIndex((other) => this.keyOf(other) === this.keyOf(item));
    for (let i = index - 1; i >= 0; i -= 1) {
      const found = at(this.shown[i] as T);
      if (found >= 0) return found + 1;
    }
    for (let i = index + 1; i < this.shown.length; i += 1) {
      const found = at(this.shown[i] as T);
      if (found >= 0) return found;
    }
    return next.length;
  }
}

/** The one React hook the binding needs, passed in so this package never loads its own React. */
type UseState = <S>(initial: S | (() => S)) => [S, (next: S | ((current: S) => S)) => void];

/**
 * `useHeldList` for an app's React: the rows of a filtered list, keeping the
 * ones the person is reading or has acted on (H50, H55).
 */
export function createUseHeldList(useState: UseState) {
  return function useHeldList<T extends object>(
    items: readonly T[],
    keyOf: (item: T) => string | number,
    view: HeldView<T>,
  ) {
    // `HeldList` is mutable: a memoized call would miss `hold` and `release`.
    "use no memo";
    const [list] = useState(() => new HeldList<T>((item) => String(keyOf(item))));
    const [, setVersion] = useState(0);
    const [controls] = useState(() => {
      const refresh = () => setVersion((version) => version + 1);
      return {
        hold: (item: T) => {
          list.hold(item);
          refresh();
        },
        release: (key: string | number) => {
          list.release(String(key));
          refresh();
        },
      };
    });
    return { items: list.view(items, view) as T[], ...controls };
  };
}
