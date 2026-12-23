"use client";

import { fetchPublicEvent, PUBLIC_EVENT_KEY } from "@/lib/public-content";
import { useServerResource } from "./use-server-resource";

/**
 * H12. Public, so invite-claim pages work signed out. A failure leaves `sizes`
 * empty: never offer a list the event may not have.
 */
export function useShirtSizes(): {
  sizes: string[];
  loading: boolean;
  error: unknown;
  reload: () => Promise<unknown>;
} {
  // Shares the public event read (#1227).
  const { data, loading, error, reload } = useServerResource(PUBLIC_EVENT_KEY, fetchPublicEvent);
  return { sizes: data?.shirtSizes ?? [], loading, error, reload };
}
