import type { PublicScheduleItem } from "@/lib/logistics";

/** H47: what is on at `now` and what starts next; activities starting together are all next. */
export function currentAndNext(items: PublicScheduleItem[], now: number) {
  const live = items.filter(
    (item) => Date.parse(item.startsAt) <= now && now < Date.parse(item.endsAt),
  );
  const nextStart = Math.min(
    ...items.map((item) => Date.parse(item.startsAt)).filter((starts) => starts > now),
  );
  const next = items.filter((item) => Date.parse(item.startsAt) === nextStart);
  return { live, next };
}
