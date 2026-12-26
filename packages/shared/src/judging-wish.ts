/** H20: which third of the judging hours a team would like to present in. */
export type JudgingWish = "no_preference" | "early" | "middle" | "late";

type Span = { from: string; until: string };

/** On a project, for its team and staff. The server works out the times. */
export interface JudgingWishState {
  canEdit: boolean;
  /** The project has its places, so the wish can no longer change them. */
  drawn: boolean;
  /** Null while the event has no judging hours. */
  times: { early: Span; middle: Span; late: Span } | null;
}

const NAMES = [
  ["no_preference", "judgingWishNone"],
  ["early", "judgingWishEarly"],
  ["middle", "judgingWishMiddle"],
  ["late", "judgingWishLate"],
] as const;

type WishKey = (typeof NAMES)[number][1] | "judgingWishRange";

/** `label` reads "At the start, 10:00 to 11:30", or only the name without judging hours. */
export function judgingWishOptions(
  times: JudgingWishState["times"],
  t: (key: WishKey, values?: Record<string, string>) => string,
  clock: (instant: string) => string,
) {
  return NAMES.map(([value, key]) => {
    const name = t(key);
    const span = value === "no_preference" ? null : times?.[value];
    const range = span
      ? t("judgingWishRange", { from: clock(span.from), until: clock(span.until) })
      : null;
    return { value: value as JudgingWish, name, range, label: range ? `${name}, ${range}` : name };
  });
}
