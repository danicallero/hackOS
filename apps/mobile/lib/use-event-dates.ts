import type { projectCreationHold } from "@hackos/shared/event-dates";
import { apiFetch } from "./api";
import { useCachedApi } from "./use-cached-api";

type EventDates = NonNullable<Parameters<typeof projectCreationHold>[0]> & {
  judgingEndsAt?: string | null;
};

const fetchEventDates = () => apiFetch<EventDates>("/api/public/event");

/** The public dates of the current edition. */
export function useEventDates(options: { enabled: boolean; cacheFirst?: boolean }) {
  return useCachedApi("public:event-dates", fetchEventDates, options);
}
