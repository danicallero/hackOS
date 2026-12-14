import { useSyncExternalStore } from "react";

interface SignInReveal {
  /** The screen underneath has its data, so the cover may open. */
  ready: boolean;
}

let reveal: SignInReveal | null = null;
const listeners = new Set<() => void>();

function publish(next: SignInReveal | null) {
  reveal = next;
  for (const listener of listeners) listener();
}

/** H4: covers the app while the first screen loads behind. */
export function startSignInReveal() {
  publish({ ready: false });
}

export function markFirstScreenReady() {
  if (reveal && !reveal.ready) publish({ ...reveal, ready: true });
}

export function endSignInReveal() {
  if (reveal) publish(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSignInReveal() {
  return useSyncExternalStore(subscribe, () => reveal);
}
