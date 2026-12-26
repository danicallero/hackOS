import { useSyncExternalStore } from "react";
import { vi } from "vitest";

// Use with `vi.mock("next/navigation", () => import("@/test/navigation-mock"))`.
export const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() };

// Next.js re-renders its hooks when the app writes the URL through `window.history`.
const listeners = new Set<() => void>();
for (const method of ["pushState", "replaceState"] as const) {
  const write = window.history[method].bind(window.history);
  window.history[method] = (...args) => {
    write(...args);
    for (const listener of listeners) listener();
  };
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const useLocationPart = (part: "pathname" | "search") =>
  useSyncExternalStore(subscribe, () => window.location[part]);

export const useRouter = () => router;
export const usePathname = () => useLocationPart("pathname");
export const useSearchParams = () => new URLSearchParams(useLocationPart("search"));
export const useParams = () => ({});
export const redirect = vi.fn();
