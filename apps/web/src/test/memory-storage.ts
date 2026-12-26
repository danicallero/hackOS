import { beforeEach } from "vitest";

/** A key is an own property, as in a browser: the app lists them with `Object.keys`. */
class MemoryStorage {
  get length(): number {
    return Object.keys(this).length;
  }

  key(index: number): string | null {
    return Object.keys(this)[index] ?? null;
  }

  getItem(key: string): string | null {
    return Object.hasOwn(this, key) ? String((this as Record<string, unknown>)[key]) : null;
  }

  setItem(key: string, value: string): void {
    Object.defineProperty(this, key, {
      configurable: true,
      enumerable: true,
      value: String(value),
      writable: true,
    });
  }

  removeItem(key: string): void {
    delete (this as Record<string, unknown>)[key];
  }

  clear(): void {
    for (const key of Object.keys(this)) delete (this as Record<string, unknown>)[key];
  }
}

/** Fresh stores per test; Node 25 replaces the ones of jsdom with a stub that has no methods. */
export function setupBrowserStorage() {
  beforeEach(() => {
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, name, { configurable: true, value: new MemoryStorage() });
  });
}
