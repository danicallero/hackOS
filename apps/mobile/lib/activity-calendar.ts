import { plainText } from "@hackos/shared/markdown-edit";
import { requireOptionalNativeModule } from "expo";

export interface CalendarActivity {
  title: string;
  description?: string | null;
  location?: string | null;
  startsAt: string;
  endsAt: string;
}

/**
 * H45: nothing is saved without the user. False when this installed build has no calendar module.
 */
export async function addActivityToCalendar(item: CalendarActivity): Promise<boolean> {
  // Checked first: Metro reports a module that fails to load as fatal, past any catch.
  if (!requireOptionalNativeModule("ExpoCalendar")) return false;
  const { createEventInCalendarAsync } =
    require("expo-calendar/legacy") as typeof import("expo-calendar/legacy");
  await createEventInCalendarAsync({
    title: item.title,
    startDate: new Date(item.startsAt),
    endDate: new Date(item.endsAt),
    location: item.location ?? undefined,
    notes: item.description ? plainText(item.description) : undefined,
  });
  return true;
}
