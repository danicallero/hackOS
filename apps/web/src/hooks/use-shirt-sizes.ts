"use client";

import { fetchPublicEvent, PUBLIC_EVENT_KEY } from "@/lib/public-content";
import { useServerResource } from "./use-server-resource";

/**
 * The event's configured shirt-size options (H12), shared by every picker in
 * the app (applications, invite claim, profile self-edit, staff user-edit)
 * so an organizer can add/remove a size from one place in event settings
 * instead of a hardcoded list per screen. Public endpoint — works for
 * unauthenticated invite-claim pages too. On failure `sizes` is empty and
 * `error` is set: never a list the event may not offer.
 */
export function useShirtSizes(): {
  sizes: string[];
  loading: boolean;
  error: unknown;
  reload: () => void;
} {
  // The sizes ride on the public event read every other reader already shares (#1227).
  const { data, loading, error, reload } = useServerResource(PUBLIC_EVENT_KEY, fetchPublicEvent);
  return { sizes: data?.shirtSizes ?? [], loading, error, reload };
}
