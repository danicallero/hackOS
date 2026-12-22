import type { LiveActivityHost } from "./host-types";

/** TypeScript and Jest resolve this file; Metro always picks host.ios.ts or host.android.ts. */
export const liveActivityHost: LiveActivityHost = {
  platform: null,
  supported: () => false,
  running: () => [],
  start: async () => null,
  update: async () => undefined,
  end: async () => undefined,
  dismissEnded: async () => undefined,
  pushToken: async () => null,
  onPushToken: () => undefined,
};

export function subscribePushToStartToken(_listener: (token: string) => void): () => void {
  return () => undefined;
}
