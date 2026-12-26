export type JudgingWish = "no_preference" | "early" | "middle" | "late";

type Span = { from: string; until: string };

/** On a project, for its team and staff. The server works out the times. */
export interface JudgingWishState {
  canEdit: boolean;
  /** The project has its places, so the wish can no longer change them. */
  drawn: boolean;
  /** From when the team can choose, while it still has to wait. */
  opensAt: string | null;
  /** In several challenges the times are those of the first presentation. */
  several: boolean;
  /** Null after the draw, without a judging start or a challenge, and with few teams. */
  times: { early: Span; middle: Span; late: Span } | null;
}

const NAMES = [
  ["no_preference", "judgingWishNone"],
  ["early", "judgingWishEarly"],
  ["middle", "judgingWishMiddle"],
  ["late", "judgingWishLate"],
] as const;

type WishKey =
  | (typeof NAMES)[number][1]
  | "judgingWishRange"
  | "judgingWish"
  | "judgingWishAsked"
  | "judgingWishHint"
  | "judgingWishFirstOnly"
  | "judgingWishOpens";

type Translate = (key: WishKey, values?: Record<string, string>) => string;

/** `label` reads "At the start, about 10:00 to 11:30", or only the name without times. */
export function judgingWishOptions(
  times: JudgingWishState["times"],
  t: Translate,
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

/** Once the places are drawn, only a wish for some hour is worth a row. */
export const showsJudgingWish = ({ drawn }: JudgingWishState, wish: string | null | undefined) =>
  !drawn || (wish ?? "no_preference") !== "no_preference";

/**
 * The name of the row and the one line under it, the same on web and mobile. Before the draw nothing
 * here may say when a team will present.
 */
export function judgingWishText(
  { drawn, several, opensAt, times }: JudgingWishState,
  t: Translate,
  format: { clock: (instant: string) => string; day: (instant: string) => string },
): { label: string; hint?: string } {
  if (drawn) return { label: t("judgingWishAsked") };
  const label = t("judgingWish");
  if (opensAt)
    return {
      label,
      hint: t("judgingWishOpens", { day: format.day(opensAt), time: format.clock(opensAt) }),
    };
  return { label, hint: t(several && times ? "judgingWishFirstOnly" : "judgingWishHint") };
}

const LONGEST_TIMER = 2_147_483_647;

/** When to ask again. Never at once, since a clock ahead of the server's would keep asking. */
export const msUntilOpens = (opensAt: string, now: number) =>
  Math.min(LONGEST_TIMER, Math.max(10_000, Date.parse(opensAt) - now + 1_000));
