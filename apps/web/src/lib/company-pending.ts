import { type Challenge, challengeNextAction, challengeState } from "./challenges";
import { formatEventDate, toDatetimeLocal } from "./datetime";
import type { MessageKey, Translate } from "./i18n";
import type { SponsorSlot } from "./sponsor-slots";
import type { Language } from "./types";

/** H73. */
export interface PendingItem {
  key: string;
  group: PendingGroup;
  name: { key: MessageKey } | { text: Challenge["title"] };
  done: boolean;
  status: MessageKey;
  statusVars?: Record<string, string | number>;
  href: string;
  /** `YYYY-MM-DD` (H71). */
  dueDate: string | null;
}

export type PendingGroup = "company" | "challenges" | "talk" | "merch" | "helper";

export type ChallengeStep = NonNullable<ReturnType<typeof challengeNextAction>>;

export const CHALLENGE_STEP_COPY: Record<ChallengeStep, MessageKey> = {
  addDescription: "nextActionChallengeDescription",
  addCriteria: "nextActionChallengeCriteria",
  addPrize: "nextActionChallengePrize",
  schedulePublish: "nextActionChallengePublish",
};

/** H45: for a representative a finished challenge is simply ready. */
const CHALLENGE_DONE: Record<ReturnType<typeof challengeState>, MessageKey> = {
  public: "challengeState_public",
  scheduled: "challengeState_scheduled",
  draft: "hiddenOption",
};

export interface CompanyPendingInput {
  /** What attendees read on the company's page (H44). */
  hasDescription: boolean;
  challenges: Challenge[];
  /** A representative never publishes (H45). */
  canPublish: boolean;
  /** Null with no hour to book and no talk. */
  talks: { slot: SponsorSlot | null; activity: { id: number } | null }[] | null;
  /** Without one, a talk with no hour is not something the company can finish. */
  hourToGive: boolean;
  merchCount: number;
  /** The ones that wait for the company's approval (#2207). */
  posts: { id: number; network: string; dueDate: string | null; href: string }[];
  /** Null unless the viewer may offer help (H61). */
  helper: { published: boolean } | null;
  dueDate: { challenges: string | null; merch: string | null; schedule: string | null };
  hrefs: { description: string; talks: string; merch: string; helper: string };
}

function challengeItem(
  challenge: Challenge,
  canPublish: boolean,
  dueDate: string | null,
): PendingItem {
  const step = challengeNextAction(challenge, canPublish);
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
    href: `/challenges/${challenge.id}`,
    dueDate: step ? dueDate : null,
  };
}

function talkItem(
  talks: NonNullable<CompanyPendingInput["talks"]>,
  hourToGive: boolean,
  href: string,
  dueDate: string | null,
): PendingItem {
  const missing = talks.length === 0 ? "sponsorBookHour" : null;
  const unplaced = hourToGive && talks.some((talk) => talk.slot === null);
  const untitled = talks.some((talk) => talk.activity === null);
  const settled = talks.some((talk) => talk.slot !== null) ? "sponsorTalkReady" : "sponsorNoHour";
  const todo: MessageKey | null =
    missing ?? (unplaced ? "companyTalkPlace" : untitled ? "companyTalkFill" : null);
  const status = todo ?? settled;
  const done = todo === null;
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

/** H73. */
export function nextPending(items: PendingItem[] | null): PendingItem | null {
  return items?.find((item) => !item.done) ?? null;
}

/** Pending first, nearest deadline first (H71, H73). */
export function companyPending(input: CompanyPendingInput): PendingItem[] {
  const items: PendingItem[] = input.challenges.map((challenge) =>
    challengeItem(challenge, input.canPublish, input.dueDate.challenges),
  );
  for (const { id, network, dueDate, href } of input.posts) {
    items.push({
      key: `post-${id}`,
      group: "company",
      name: { key: "companyPostTitle" },
      done: false,
      status: "companyPostWaiting",
      statusVars: { network },
      href,
      dueDate,
    });
  }
  items.push({
    key: "description",
    group: "company",
    name: { key: "companyDescriptionStep" },
    done: input.hasDescription,
    status: input.hasDescription ? "companyDescriptionReady" : "nextActionChallengeDescription",
    href: input.hrefs.description,
    dueDate: null,
  });
  if (input.talks)
    items.push(talkItem(input.talks, input.hourToGive, input.hrefs.talks, input.dueDate.schedule));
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

/** `today` is the event zone's day. */
export function isOverdue(dueDate: string | null, today: string): boolean {
  return dueDate !== null && dueDate < today;
}

/** Noon UTC lands on the same calendar day in any event zone. */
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
