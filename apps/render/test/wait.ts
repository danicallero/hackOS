import { vi } from "vitest";

/**
 * For what depends on the disk or another process: a busy CI machine goes past the one second that
 * `vi.waitFor` gives. Below the five of a test, so the one that fails is the condition.
 */
export const eventually = <T>(check: () => T | Promise<T>) => vi.waitFor(check, 4_000);
