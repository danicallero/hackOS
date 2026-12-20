import { type Challenge, challengeNextAction, challengeState } from "./challenges";
import { formatEventDate, toDatetimeLocal } from "./datetime";
import type { MessageKey, Translate } from "./i18n";
import type { SponsorSlot } from "./sponsor-slots";
import type { Language } from "./types";

/** H73: one thing a company keeps for the event and whether it still needs something. */
export interface PendingItem {
  key: string;
  /** The company page's section that holds it. */
  group: PendingGroup;
  /** Message key of the item's name, or the challenge's own title. */
  name: { key: MessageKey } | { text: Challenge["title"] };
  done: boolean;
  /** What is missing, or the state it is in once nothing is. */
  status: MessageKey;
  statusVars?: Record<string, string | number>;
  href: string;
  /** The organisation's deadline for the item's page, `YYYY-MM-DD` (H71). */
  dueDate: string | null;
}

export type PendingGroup = "challenges" | "talk" | "merch" | "helper";

export const PENDING_GROUP_TITLE: Record<PendingGroup, MessageKey> = {
  challenges: "challenges",
  talk: "sponsorScheduleTab",
  merch: "sponsorMerch",
  helper: "companyStepHelp",
};

export type ChallengeStep = NonNullable<ReturnType<typeof challengeNextAction>>;

export const CHALLENGE_STEP_COPY: Record<ChallengeStep, MessageKey> = {
  addDescription: "nextActionChallengeDescription",
  addCriteria: "nextActionChallengeCriteria",
  addPrize: "nextActionChallengePrize",
  addJudgingCriterion: "nextActionChallengeJudging",
  schedulePublish: "nextActionChallengePublish",
};

const CHALLENGE_STEP_TAB: Partial<Record<ChallengeStep, string>> = {
  addJudgingCriterion: "judging",
  schedulePublish: "publish",
};

/** Staff see the publication state; for a representative a finished challenge is simply ready (H45). */
const CHALLENGE_DONE: Record<ReturnType<typeof challengeState>, MessageKey> = {
  public: "challengeState_public",
  scheduled: "challengeState_scheduled",
  draft: "hiddenOption",
};

export interface CompanyPendingInput {
  challenges: Challenge[];
  /** The organisation also publishes; a representative never does (H45). */
  canPublish: boolean;
  /** Null while the company has no hour to book and no talk. */
  talks: { slot: SponsorSlot | null; activity: { id: number } | null }[] | null;
  merchCount: number;
  /** Null unless the viewer may offer help to teams (H61). */
  helper: { published: boolean } | null;
  dueDate: { challenges: string | null; merch: string | null; schedule: string | null };
  hrefs: { talks: string; merch: string; helper: string };
}

function challengeItem(
  challenge: Challenge,
  canPublish: boolean,
  dueDate: string | null,
): PendingItem {
  const step = challengeNextAction(challenge, canPublish);
  const href = `/challenges/${challenge.id}`;
  const tab = step && CHALLENGE_STEP_TAB[step];
  return {
    key: `challenge-${challenge.id}`,
    group: "challenges",
    name: { text: challenge.title_i18n ?? challenge.title },
    done: step === null,
    status: step
      ? CHALLENGE_STEP_COPY[step]
      : !canPublish && challengeState(challenge) !== "public"
        ? "companyChallengeReady"
        : CHALLENGE_DONE[challengeState(challenge)],
    href: tab ? `${href}?tab=${tab}` : href,
    dueDate: step ? dueDate : null,
  };
}

function talkItem(
  talks: NonNullable<CompanyPendingInput["talks"]>,
  href: string,
  dueDate: string | null,
): PendingItem {
  const missing = talks.length === 0 ? "sponsorBookHour" : null;
  const unplaced = talks.some((talk) => talk.slot === null);
  const untitled = talks.some((talk) => talk.activity === null);
  const status: MessageKey =
    missing ?? (unplaced ? "companyTalkPlace" : untitled ? "companyTalkFill" : "sponsorTalkReady");
  const done = status === "sponsorTalkReady";
  return {
    key: "talk",
    group: "talk",
    name: { key: "sponsorScheduleTab" },
    done,
    status,
    href,
    dueDate: done ? null : dueDate,
  };
}

/** The pending item to do first: the nearest deadline, then the list's own order (H73). */
export function nextPending(items: PendingItem[] | null): PendingItem | null {
  return items?.find((item) => !item.done) ?? null;
}

/**
 * Everything a company keeps for the event, what each still needs and where to
 * resolve it, pending first and the nearest deadline first (H71, H73).
 */
export function companyPending(input: CompanyPendingInput): PendingItem[] {
  const items: PendingItem[] = input.challenges.map((challenge) =>
    challengeItem(challenge, input.canPublish, input.dueDate.challenges),
  );
  if (input.talks) items.push(talkItem(input.talks, input.hrefs.talks, input.dueDate.schedule));
  const hasMerch = input.merchCount > 0;
  items.push({
    key: "merch",
    group: "merch",
    name: { key: "sponsorMerch" },
    done: hasMerch,
    status: hasMerch ? "pendingMerchItems" : "companyMerchAdd",
    statusVars: hasMerch ? { count: input.merchCount } : undefined,
    href: input.hrefs.merch,
    dueDate: hasMerch ? null : input.dueDate.merch,
  });
  if (input.helper) {
    const { published } = input.helper;
    items.push({
      key: "helper",
      group: "helper",
      name: { key: "companyStepHelp" },
      done: published,
      status: published ? "companyHelpOn" : "companyHelpOff",
      href: input.hrefs.helper,
      dueDate: null,
    });
  }
  const rank = (item: PendingItem) => (item.done ? 1 : 0);
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        rank(a.item) - rank(b.item) ||
        (a.item.dueDate ?? "9999").localeCompare(b.item.dueDate ?? "9999") ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}

/** `today` is the event zone's day, `YYYY-MM-DD`. */
export function isOverdue(dueDate: string | null, today: string): boolean {
  return dueDate !== null && dueDate < today;
}

/** A calendar day at noon UTC lands on the same day in any event zone. */
export function formatDueDate(dueDate: string, language: Language) {
  return formatEventDate(`${dueDate}T12:00:00Z`, language, "dayMonth");
}

export function eventToday(): string {
  return toDatetimeLocal(new Date().toISOString()).slice(0, 10);
}

export function deadlineText(dueDate: string | null, t: Translate, language: Language) {
  if (!dueDate) return undefined;
  const date = formatDueDate(dueDate, language);
  return t(isOverdue(dueDate, eventToday()) ? "overdueLabel" : "dueDateLabel", { date });
}
