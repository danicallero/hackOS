import { toDatetimeLocal } from "@/lib/datetime";

/** The hours of the plan, and how much of them a queue takes. */

/** So that the end of the judging never sits on the edge. */
const AFTER_END = 15;
/** Room for the label of the end, as shares of the width: it is centred, an hour starts at its mark. */
const END_LABEL = { before: 0.2, after: 0.1 };

export interface PlanScale {
  /** Minutes from side to side. */
  size: number;
  /** When the judging ends; null without judging hours. */
  length: number | null;
}

export const planScale = (length: number | null, finishes: number[]): PlanScale => ({
  length,
  size: Math.max(60, AFTER_END + Math.max(length ?? 0, ...finishes)),
});

const percent = (minutes: number, { size }: PlanScale) => `${(minutes / size) * 100}%`;
const place = (from: number, to: number, scale: PlanScale): React.CSSProperties => ({
  left: percent(from, scale),
  width: percent(to - from, scale),
});

/** Late is told by its stripes too, not only by its colour. */
const STRIPES: React.CSSProperties = {
  backgroundImage:
    "repeating-linear-gradient(135deg, var(--destructive) 0 2px, transparent 2px 6px)",
};

/** Whole hours of the clock, or of the judging while it has no start. */
function wholeHours(origin: string | null, { size, length }: PlanScale) {
  const minute = origin === null ? 0 : Number(toDatetimeLocal(origin).slice(14, 16));
  const first = (60 - minute) % 60;
  return Array.from(
    { length: Math.max(0, Math.floor((size - first) / 60) + 1) },
    (_, index) => first + index * 60,
  ).filter(
    (hour) =>
      length === null ||
      hour < length - size * END_LABEL.before ||
      hour > length + size * END_LABEL.after,
  );
}

export function PlanHours({
  scale,
  origin,
  end,
  time,
}: {
  scale: PlanScale;
  origin: string | null;
  /** The label of the end of the judging. */
  end: string;
  time: (minutes: number) => string;
}) {
  return (
    <span className="relative block h-5 tabular-nums">
      {wholeHours(origin, scale).map((minute) => (
        <span key={minute} className="absolute" style={{ left: percent(minute, scale) }}>
          {time(minute)}
        </span>
      ))}
      {scale.length !== null && (
        <span
          className="absolute -translate-x-1/2 font-semibold whitespace-nowrap text-foreground"
          style={{ left: percent(scale.length, scale) }}
        >
          {end}
        </span>
      )}
    </span>
  );
}

/** Decorative: the row says the same in words. */
export function PlanBar({
  finish,
  worst = null,
  scale,
}: {
  /** Null without a room. */
  finish: number | null;
  /** After simulating, the latest it ended. */
  worst?: number | null;
  scale: PlanScale;
}) {
  const { length } = scale;
  const end = finish ?? 0;
  const onTime = length === null ? end : Math.min(end, length);
  return (
    <span aria-hidden="true" className="relative block h-9">
      {worst !== null && worst > end && (
        <span
          data-plan-worst=""
          className="absolute inset-y-2 bg-primary/20"
          style={place(end, worst, scale)}
        />
      )}
      <span className="absolute inset-y-2 bg-primary/60" style={place(0, onTime, scale)} />
      {end > onTime && (
        <span
          data-plan-late=""
          className="absolute inset-y-2 bg-destructive/20 outline -outline-offset-1 outline-destructive"
          style={{ ...place(onTime, end, scale), ...STRIPES }}
        />
      )}
      {length !== null && (
        <span
          className="absolute inset-y-0 border-l-2 border-foreground"
          style={{ left: percent(length, scale) }}
        />
      )}
    </span>
  );
}
