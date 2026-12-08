import { useSyncExternalStore } from "react";

export interface RevealOrigin {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SignInReveal {
  origin: RevealOrigin;
  /** The screen underneath has its data, so the cover may open. */
  ready: boolean;
}

let reveal: SignInReveal | null = null;
const listeners = new Set<() => void>();

function publish(next: SignInReveal | null) {
  reveal = next;
  for (const listener of listeners) listener();
}

/** H4: covers the app from the sign-in button while the first screen loads behind. */
export function startSignInReveal(origin: RevealOrigin) {
  publish({ origin, ready: false });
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
