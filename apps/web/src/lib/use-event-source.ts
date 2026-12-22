"use client";

import type { SseEnvelope } from "@hackos/shared/events";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { API_URL } from "@/lib/env";
import {
  type SseResyncContext,
  type SseResyncReason,
  sseIdentitySnapshot,
  subscribeSseIdentity,
  subscribeToSse,
} from "@/lib/sse-broker";

/** H38, H41-H42. Events are signals to refetch, not state (packages/shared/src/events.ts). */

export type { SseEnvelope } from "@hackos/shared/events";

interface UseEventSourceOptions {
  /** Omit to receive every message. */
  events?: readonly string[];
  /** Keep it stable or it re-subscribes. */
  onEvent?: (envelope: SseEnvelope) => void;
  enabled?: boolean;
  /** A change closes the old stream. */
  identityKey?: string | number | null;
  onResync?: (context: SseResyncContext) => void;
}

/** #892. */
export function useEventSource(
  scope: string,
  { events, onEvent, enabled = true, identityKey = null, onResync }: UseEventSourceOptions = {},
): { connected: boolean; hasConnected: boolean } {
  const [connected, setConnected] = useState(false);
  const [hasConnected, setHasConnected] = useState(false);
  const sessionIdentity = useSyncExternalStore(
    subscribeSseIdentity,
    sseIdentitySnapshot,
    () => null,
  );
  // Refs keep the latest callbacks without forcing a resubscribe.
  const onEventRef = useRef(onEvent);
  const onResyncRef = useRef(onResync);
  const hasPreviousIdentityKey = useRef(false);
  const previousIdentityKey = useRef<string | number | null>(null);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);
  useEffect(() => {
    onResyncRef.current = onResync;
  }, [onResync]);

  const eventsKey = events ? events.join(",") : "";

  useEffect(() => {
    // SSR and component tests have no window.
    if (!enabled || !scope || typeof window === "undefined") return;

    const names = eventsKey ? eventsKey.split(",") : null;
    const unsubscribe = subscribeToSse(scope, API_URL, {
      events: names ?? undefined,
      onConnectionChange: (next) => {
        setConnected(next);
        if (next) setHasConnected(true);
      },
      onEvent: (envelope) => onEventRef.current?.(envelope),
      onResync: (context) => onResyncRef.current?.(context),
      identityKey: sessionIdentity,
    });

    if (hasPreviousIdentityKey.current && previousIdentityKey.current !== identityKey) {
      onResyncRef.current?.({
        reason: "identity-change" satisfies SseResyncReason,
        topic: scope,
        lastEventId: null,
      });
    }
    hasPreviousIdentityKey.current = true;
    previousIdentityKey.current = identityKey;

    return () => {
      unsubscribe();
      setConnected(false);
      setHasConnected(false);
    };
  }, [scope, enabled, eventsKey, identityKey, sessionIdentity]);

  return { connected, hasConnected };
}
