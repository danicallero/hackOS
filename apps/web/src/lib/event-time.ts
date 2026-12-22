"use client";

// H45/H47: times use the event's zone. SessionProvider publishes it here so non-React
// code agrees; until then the browser zone stands in.

import { deviceTimeZone, zoneAbbreviation } from "@hackos/shared/event-time";
import { createEventTimeZoneStore } from "@hackos/shared/event-time-store";
import { useSyncExternalStore } from "react";

const { setEventTimeZone, getEventTimeZone, subscribe } = createEventTimeZoneStore();

export { getEventTimeZone, setEventTimeZone };

export function useEventTimeZone(): string {
  return useSyncExternalStore(subscribe, getEventTimeZone, getEventTimeZone);
}

/** "" when the browser shares the event zone. */
export function useEventZoneHint(locale?: string): string {
  const zone = useEventTimeZone();
  if (zone === deviceTimeZone()) return "";
  return zoneAbbreviation(zone, locale);
}
