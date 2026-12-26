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
  /** With too few teams for `times`: when the first presentation will have started by. */
  allBefore: string | null;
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
  | "judgingWishFirst"
  | "judgingWishAsked"
  | "judgingWishHint"
  | "judgingWishFirstOnly"
  | "judgingWishFewTeams"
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
 * The name of the row and the note under it, the same on web and mobile. `firstOnly` says which
 * presentation the hours are for, when the team has others.
 */
export function judgingWishText(
  { drawn, several, opensAt, times, allBefore }: JudgingWishState,
  t: Translate,
  format: { clock: (instant: string) => string; day: (instant: string) => string },
): { label: string; hint?: string; firstOnly?: string } {
  if (drawn) return { label: t("judgingWishAsked") };
  const label = t(several ? "judgingWishFirst" : "judgingWish");
  if (opensAt)
    return {
      label,
      hint: t("judgingWishOpens", { day: format.day(opensAt), time: format.clock(opensAt) }),
    };
  if (allBefore)
    return { label, hint: t("judgingWishFewTeams", { time: format.clock(allBefore) }) };
  return {
    label,
    hint: t("judgingWishHint"),
    ...(several && times && { firstOnly: t("judgingWishFirstOnly") }),
  };
}

const LONGEST_TIMER = 2_147_483_647;

/** When to ask again. Never at once, since a clock ahead of the server's would keep asking. */
export const msUntilOpens = (opensAt: string, now: number) =>
  Math.min(LONGEST_TIMER, Math.max(10_000, Date.parse(opensAt) - now + 1_000));
