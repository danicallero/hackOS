"use client";

import { CAPABILITIES, type Capability } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, REALTIME_SCOPES, SSE_TOPICS } from "@hackos/shared/events";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useEventSource } from "@/lib/use-event-source";
import { ApiError, api } from "./api";
import { API_URL } from "./env";
import { setEventTimeZone } from "./event-time";
import { clearReviewDrafts, setReviewDraftOwner } from "./review-draft";
import { setServerStateIdentity, setServerStateLanguage } from "./server-state";
import { registerSignOutListener } from "./sign-out-events";
import { setSseIdentity } from "./sse-broker";
import type { Me } from "./types";
import { getViewedEdition, resetViewedEdition, subscribeViewedEdition } from "./viewed-edition";

type SessionStatus = "loading" | "authenticated" | "unauthenticated";

interface SessionContextValue {
  me: Me | null;
  status: SessionStatus;
  /** Lets pending-removal offer a retry without redirecting. */
  error: Error | null;
  /** `fresh` when this client has just changed the account: a read already in flight is too old. */
  refresh: (options?: { fresh?: boolean }) => Promise<void>;
  /** Includes the `*` admin wildcard (H8). */
  can: (capability: Capability) => boolean;
  canAny: (...capabilities: Capability[]) => boolean;
  isPureApplicant: boolean;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [error, setError] = useState<Error | null>(null);
  const meRef = useRef<Me | null>(null);
  const requestId = useRef(0);
  const inFlight = useRef<Promise<void> | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    // A response still in flight with the old cookie must not revive the ended session.
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = null;
    requestId.current += 1;
    inFlight.current = null;
    setSseIdentity(null, API_URL);
    setServerStateIdentity(null);
    clearReviewDrafts();
    resetViewedEdition();
    setEventTimeZone(null);
    meRef.current = null;
    setMe(null);
    setStatus("unauthenticated");
    setError(null);
  }, []);

  const refresh = useCallback(async ({ fresh = false }: { fresh?: boolean } = {}) => {
    if (inFlight.current && !fresh) return inFlight.current;

    const request = (async () => {
      const currentRequest = ++requestId.current;
      try {
        let data: Me;
        try {
          data = await api.get<Me>("/api/me");
        } catch (err) {
          // A remembered edition that can no longer be viewed answers 403/404;
          // fall back to the current edition once instead of bouncing to login.
          if (
            err instanceof ApiError &&
            (err.status === 403 || err.status === 404) &&
            getViewedEdition() !== null
          ) {
            resetViewedEdition();
            data = await api.get<Me>("/api/me");
          } else {
            throw err;
          }
        }
        if (currentRequest !== requestId.current) return;
        setSseIdentity(data.id, API_URL);
        setServerStateIdentity(data.id);
        setReviewDraftOwner({ userId: data.id, eventKey: data.edition?.eventKey ?? "current" });
        setServerStateLanguage(data.language);
        meRef.current = data;
        setEventTimeZone(data.eventTimezone);
        setMe(data);
        setStatus("authenticated");
        setError(null);
      } catch (err) {
        if (currentRequest !== requestId.current) return;
        if (err instanceof ApiError && err.status === 401) {
          setSseIdentity(null, API_URL);
          setServerStateIdentity(null);
          // The session ran out: the same person may sign in again and find their edits.
          setReviewDraftOwner(null);
          resetViewedEdition();
          meRef.current = null;
          setMe(null);
          setStatus("unauthenticated");
          setError(null);
          return;
        }
        // Clearing `me` on a transient failure would make AuthGuard redirect to login
        // and hide the pending-removal retry path.
        setError(err instanceof Error ? err : new Error("Failed to refresh session"));
        if (meRef.current) {
          setStatus("authenticated");
          return;
        }
        // Without a first profile there is no identity that is safe to render.
        setMe(null);
        setStatus("unauthenticated");
      }
    })();
    let tracked: Promise<void>;
    tracked = request.finally(() => {
      if (inFlight.current === tracked) inFlight.current = null;
    });
    inFlight.current = tracked;
    return tracked;
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      refreshTimer.current = null;
      void refresh();
    }, 150);
  }, [refresh]);
  useEffect(
    () => () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    },
    [],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => registerSignOutListener(clear), [clear]);

  // A read still in flight belongs to the previous edition and is superseded.
  useEffect(
    () =>
      subscribeViewedEdition(() => {
        void refresh({ fresh: true });
      }),
    [refresh],
  );

  // Session changes arrive on the personal topic, which keeps the shell to one SSE connection.
  useEventSource(REALTIME_SCOPES.PERSONAL, {
    events: [
      EVENTS.USER_SESSION_CHANGED,
      EVENTS.USER_QUEUE_CHANGED,
      EVENTS.LOGISTICS_WALLET_PASS_UPDATED,
    ],
    onEvent: scheduleRefresh,
    onResync: scheduleRefresh,
    enabled: status === "authenticated",
  });

  // Edition lifecycle changes read-only state and capabilities for everyone viewing it.
  useEventSource(domainScope(SSE_TOPICS.IDENTITY), {
    events: [EVENTS.EDITION_CHANGED],
    onEvent: scheduleRefresh,
    onResync: scheduleRefresh,
    enabled: status === "authenticated",
  });

  const value = useMemo<SessionContextValue>(() => {
    const caps = new Set<string>(me?.capabilities ?? []);
    const can = (capability: Capability) =>
      caps.has(CAPABILITIES.ADMIN_ALL) || caps.has(capability);
    return {
      me,
      status,
      error,
      refresh,
      can,
      canAny: (...capabilities: Capability[]) => capabilities.some(can),
      isPureApplicant: !!me && !me.hasEventAccess,
    };
  }, [me, status, error, refresh]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSessionContext(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSessionContext must be used within <SessionProvider>");
  return ctx;
}

export function useMe(): Me | null {
  return useSessionContext().me;
}

/** H8 */
export function useCan(capability: Capability): boolean {
  return useSessionContext().can(capability);
}
