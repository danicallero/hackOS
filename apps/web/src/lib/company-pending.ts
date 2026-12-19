import { type Challenge, challengeNextAction, challengeState } from "./challenges";
import { formatEventDate, toDatetimeLocal } from "./datetime";
import type { MessageKey, Translate } from "./i18n";
import type { SponsorSlot } from "./sponsor-slots";
import type { Language } from "./types";

/** H73: one thing a company keeps for the event and whether it still needs something. */
export interface PendingItem {
  key: string;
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

const CHALLENGE_DONE: Record<ReturnType<typeof challengeState>, MessageKey> = {
  public: "challengeState_public",
  scheduled: "challengeState_scheduled",
  draft: "hiddenOption",
};

export interface TeamAnswers {
  members: { userId: number; items: { answer: unknown }[] }[];
}

/** The viewer's own part as a member of the company: their answers and dietary data (H43, #933). */
export interface CompanySelf {
  userId: number;
  dietaryMissing: boolean;
}

export interface CompanyPendingInput {
  challenges: Challenge[];
  /** The organisation also publishes; a representative never does (H45). */
  canPublish: boolean;
  /** Null while the company has no hour to book and no talk. */
  talks: { slot: SponsorSlot | null; activity: { id: number } | null }[] | null;
  merchCount: number;
  /** Every member of the company with what they were asked; only its own members read it (H55). */
  team: TeamAnswers | null;
  /** Null for staff, who are not a member, and for a member without event access. */
  self: CompanySelf | null;
  /** Null unless the viewer may offer help to teams (H61). */
  helper: { published: boolean } | null;
  dueDate: { challenges: string | null; merch: string | null; schedule: string | null };
  hrefs: {
    talks: string;
    merch: string;
    rsvp: string;
    team: string;
    dietary: string;
    attendance: string;
    helper: string;
  };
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
    name: { text: challenge.title_i18n ?? challenge.title },
    done: step === null,
    status: step ? CHALLENGE_STEP_COPY[step] : CHALLENGE_DONE[challengeState(challenge)],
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
    missing ?? (unplaced ? "sponsorNoHour" : untitled ? "sponsorTalkMissing" : "sponsorTalkReady");
  const done = status === "sponsorTalkReady";
  return {
    key: "talk",
    name: { key: "sponsorScheduleTab" },
    done,
    status,
    href,
    dueDate: done ? null : dueDate,
  };
}

/** Colleagues fill in their own allergies and answers, so the first step is bringing them in. */
function teamItem(team: TeamAnswers, href: string): PendingItem {
  const count = team.members.length;
  const done = count > 1;
  return {
    key: "team",
    name: { key: "companyStepTeam" },
    done,
    status: done ? "companyTeamMembers" : "companyTeamInvite",
    statusVars: done ? { count } : undefined,
    href,
    dueDate: null,
  };
}

function selfItem(
  self: CompanySelf,
  team: TeamAnswers | null,
  hrefs: CompanyPendingInput["hrefs"],
): PendingItem {
  const own = team?.members.find((member) => member.userId === self.userId);
  const unanswered = own?.items.some((item) => item.answer === null) ?? false;
  const step = self.dietaryMissing ? "dietary" : unanswered ? "attendance" : null;
  return {
    key: "self",
    name: { key: "companyStepYou" },
    done: step === null,
    status:
      step === "dietary" ? "companySelfDietary" : step ? "companySelfRsvp" : "companySelfDone",
    href: step === "attendance" ? hrefs.attendance : hrefs.dietary,
    dueDate: null,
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
  const items: PendingItem[] = [];
  if (input.team && input.self) items.push(teamItem(input.team, input.hrefs.team));
  if (input.self) items.push(selfItem(input.self, input.team, input.hrefs));
  items.push(
    ...input.challenges.map((challenge) =>
      challengeItem(challenge, input.canPublish, input.dueDate.challenges),
    ),
  );
  if (input.talks) items.push(talkItem(input.talks, input.hrefs.talks, input.dueDate.schedule));
  const hasMerch = input.merchCount > 0;
  items.push({
    key: "merch",
    name: { key: "sponsorMerch" },
    done: hasMerch,
    status: hasMerch ? "pendingMerchItems" : "merchEmpty",
    statusVars: hasMerch ? { count: input.merchCount } : undefined,
    href: input.hrefs.merch,
    dueDate: hasMerch ? null : input.dueDate.merch,
  });
  const asked = input.team?.members.filter((member) => member.items.length > 0) ?? [];
  if (asked.length > 0) {
    const silent = asked.filter((member) =>
      member.items.some((item) => item.answer === null),
    ).length;
    items.push({
      key: "rsvp",
      name: { key: "pendingTeamAnswers" },
      done: silent === 0,
      status: silent === 0 ? "pendingTeamAnswered" : "pendingTeamSilent",
      statusVars: { count: silent, total: asked.length },
      href: input.hrefs.rsvp,
      dueDate: null,
    });
  }
  if (input.helper) {
    const { published } = input.helper;
    items.push({
      key: "helper",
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
