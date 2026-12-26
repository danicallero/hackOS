import * as SecureStore from "expo-secure-store";
import { useEffect, useReducer } from "react";

/**
 * One device-wide preferences record, kept in module scope for synchronous reads and in SecureStore
 * across launches. `parse` turns whatever was stored into a valid record, so an old or damaged
 * value falls back to the defaults.
 */
export function createPersistedPrefs<T extends object>({
  defaults,
  key,
  parse,
}: {
  defaults: T;
  key: string;
  parse: (stored: unknown) => T;
}) {
  let session: T | null = null;
  const listeners = new Set<() => void>();
  let hydration: Promise<void> | null = null;
  let writeQueue: Promise<void> = Promise.resolve();

  const read = (): T => session ?? defaults;

  function persist() {
    const snapshot = JSON.stringify(session);
    writeQueue = writeQueue.catch(() => {}).then(() => SecureStore.setItemAsync(key, snapshot));
  }

  /** Loads the saved choices once; a choice already made this session keeps its newer value. */
  function hydrate(): Promise<void> {
    hydration ??= (async () => {
      try {
        const stored = await SecureStore.getItemAsync(key);
        if (stored && !session) session = parse(JSON.parse(stored));
      } catch (error) {
        console.warn("Could not read saved preferences", error);
      }
      announce();
    })();
    return hydration;
  }

  function announce() {
    for (const listener of listeners) listener();
  }

  /** Every screen that shows these choices follows, not only the one that changed them. */
  function write(patch: Partial<T>) {
    session = { ...read(), ...patch };
    persist();
    announce();
  }

  function reset() {
    session = null;
    persist();
    announce();
  }

  /** Signing out forgets the device's choices, like the other per-person hints. */
  async function clear(): Promise<void> {
    session = null;
    hydration = null;
    await writeQueue.catch(() => {});
    await SecureStore.deleteItemAsync(key);
  }

  function usePrefs() {
    const [, refresh] = useReducer((count: number) => count + 1, 0);
    useEffect(() => {
      listeners.add(refresh);
      void hydrate();
      return () => {
        listeners.delete(refresh);
      };
    }, []);
    return {
      prefs: read(),
      update: write,
    };
  }

  return { clear, hydrate, read, reset, usePrefs, write };
}
