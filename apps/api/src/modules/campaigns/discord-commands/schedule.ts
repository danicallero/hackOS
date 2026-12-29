import { formatInZone } from "@hackos/shared/event-time";
import type { Language } from "@hackos/shared/locale";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { currentAndNext } from "@hackos/shared/schedule-now";
import { pool } from "../../../db/pool.js";
import { getEventTimezone } from "../../../lib/event-info.js";
import { readScheduleFor } from "../../logistics/schedule.js";
import { fitLines, plain, shown, textIn } from "./messages.js";

const ANYBODY = { isStaff: false, audiences: new Set<never>() };

/** H47: the whole channel reads it, so only with what anybody can see without an account. */
export async function scheduleAnswer(language: Language) {
  const say = textIn(language);
  const [items, timeZone] = await Promise.all([readScheduleFor(ANYBODY), getEventTimezone(pool)]);
  const now = Date.now();
  const { live, next } = currentAndNext(items, now);
  const write = (at: string | number, options: Intl.DateTimeFormatOptions) =>
    formatInZone(at, timeZone, language, options);
  const time = (at: string) => write(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const date = (at: string | number) => write(at, { day: "numeric", month: "numeric" });
  const startOf = (at: string) =>
    date(at) === date(now)
      ? say("scheduleAt", { time: time(at) })
      : say("scheduleOn", {
          time: time(at),
          day: write(at, { weekday: "long", day: "numeric", month: "long" }),
        });
  const list = (found: typeof items, when: (item: (typeof items)[number]) => string) =>
    fitLines(
      found.map((item) => {
        const { title, location } = resolveScheduleText(item, language);
        const details = [when(item), location && plain(location)].filter(Boolean).join(", ");
        return `**${plain(title)}**\n${details}`;
      }),
    );
  const fields = [
    {
      name: say("scheduleNow"),
      value: list(live, ({ endsAt }) => say("scheduleUntil", { time: time(endsAt) })),
    },
    { name: say("scheduleNext"), value: list(next, ({ startsAt }) => startOf(startsAt)) },
  ].filter(({ value }) => value);
  return shown({
    title: say("scheduleTitle"),
    ...(fields.length === 0 && { description: say("scheduleNothing") }),
    fields,
    link: { label: say("openSchedule"), path: "/timetable" },
  });
}
