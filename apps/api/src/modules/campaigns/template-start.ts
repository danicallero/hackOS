import {
  activityKindLabelKey,
  isMealActivityKind,
  toActivityKind,
} from "@hackos/shared/activity-kinds";
import type {
  CampaignTemplateStart,
  CampaignTemplateSubject,
} from "@hackos/shared/campaign-template-start";
import {
  type CampaignTemplateSpec,
  campaignFieldProblems,
  campaignTemplate,
} from "@hackos/shared/campaign-templates";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import {
  formatDateRangeInZone,
  formatInZone,
  wallClockToInstant,
  zonedParts,
} from "@hackos/shared/event-time";
import { joinNames } from "@hackos/shared/intl";
import type { Language } from "@hackos/shared/locale";
import { resolveScheduleText } from "@hackos/shared/localized-text";
import { pool } from "../../db/pool.js";
import { type EventSettings, readEventSettings } from "../../lib/event-info.js";
import { translateCommon, translateEmail } from "../../lib/i18n.js";
import { BadRequestError } from "../../runtime/errors.js";
import { type AudienceScheduleItem, readScheduleFor } from "../logistics/schedule.js";
import { visibleWinnerRows } from "../projects/winner-publication.js";
import type { TemplateParams, TemplateStartQuery } from "./schemas.js";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const ANYBODY = { isStaff: false, audiences: new Set<never>() };

type Fields = Record<string, string | null | undefined>;

interface Start {
  language: Language;
  edition: EventSettings;
  /** The day the post goes out, or now when nobody has planned it. */
  from: number;
}

export function templateNamed(templateId: string): CampaignTemplateSpec {
  const template = campaignTemplate(templateId);
  if (template) return template;
  throw new BadRequestError(`Unknown template "${templateId}"`, {
    code: ERROR_REASONS.CAMPAIGN_TEMPLATE_UNKNOWN,
  });
}

/** A text that does not fit is left for the author: cut short it would say something else. */
function fitting(template: CampaignTemplateSpec, fields: Fields): Record<string, string> {
  const written = Object.fromEntries(
    Object.entries(fields).flatMap(([name, text]) => (text?.trim() ? [[name, text.trim()]] : [])),
  );
  const unfit = new Set(campaignFieldProblems(template, written).map(({ name }) => name));
  return Object.fromEntries(Object.entries(written).filter(([name]) => !unfit.has(name)));
}

const say = ({ language }: Start, key: string, count?: number) =>
  translateEmail(`campaignStart.${key}`, language, { count });

/** With the year while it fits, as across two months it does not. */
function datesOf({ edition, language }: Start, maxLength: number): string {
  const { event_starts_at: start, event_ends_at: end, timezone } = edition;
  const whole = formatDateRangeInZone(start?.toISOString(), end?.toISOString(), timezone, language);
  if (whole.length <= maxLength || !start) return whole;
  const day = { day: "numeric", month: "short" } as const;
  return [start, end ?? start]
    .map((date) => formatInZone(date, timezone, language, day))
    .join(" - ");
}

/** Days of the calendar where the event is, so the eve is one day whatever the hour. */
function daysUntil(start: Date, from: number, timeZone: string): number {
  const dayOf = (at: number) => {
    const { year, month, day } = zonedParts(at, timeZone);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((dayOf(start.getTime()) - dayOf(from)) / DAY_MS);
}

function countdown(start: Start): Fields {
  const { edition, from } = start;
  const about = { date: datesOf(start, 28), place: edition.venue_name };
  if (!edition.event_starts_at) return about;
  const days = daysUntil(edition.event_starts_at, from, edition.timezone);
  if (days < 1) return about;
  return {
    ...about,
    before: say(start, "countdownBefore", days),
    number: String(days),
    after: say(start, "countdownAfter", days),
  };
}

function announcement(start: Start): Fields {
  const { venue_name, hacking_starts_at: opens, hacking_ends_at: closes } = start.edition;
  const hours = opens && closes ? (closes.getTime() - opens.getTime()) / HOUR_MS : 0;
  return {
    place: venue_name,
    dates: datesOf(start, 28),
    duration: Number.isInteger(hours) && hours > 0 ? say(start, "duration", hours) : null,
  };
}

const placesLeft = (start: Start): Fields => ({
  before: say(start, "placesBefore"),
  after: say(start, "placesAfter"),
  dates: datesOf(start, 28),
  place: start.edition.venue_name,
});

const ABOUT_EDITION: Record<string, (start: Start) => Fields> = {
  announcement,
  countdown,
  "places-left": placesLeft,
};

interface Subject {
  id: string;
  label: string;
  fields: Fields;
}

/** H47: only what anybody can see without an account, because a post is for everybody. */
async function scheduled(
  { from }: Start,
  isWanted: (item: AudienceScheduleItem) => boolean,
): Promise<AudienceScheduleItem[]> {
  const items = (await readScheduleFor(ANYBODY)).filter(isWanted);
  const ahead = items.filter(({ endsAt }) => new Date(endsAt).getTime() > from);
  return ahead.length > 0 ? ahead : items;
}

function capitalized(text: string, language: Language): string {
  return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
}

function whenAndWhere({ edition, language }: Start, item: AudienceScheduleItem) {
  const write = (options: Intl.DateTimeFormatOptions) =>
    formatInZone(item.startsAt, edition.timezone, language, options);
  const text = resolveScheduleText(item, language);
  const day = capitalized(`${write({ weekday: "long" })} ${write({ day: "numeric" })}`, language);
  const time = write({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return {
    title: text.title,
    label: `${text.title}, ${day}, ${time}`,
    day,
    time,
    place: text.location,
  };
}

async function activities(start: Start): Promise<Subject[]> {
  const label = translateCommon(start.language);
  const items = await scheduled(start, ({ type }) => !isMealActivityKind(type));
  return items.map((item) => {
    const { label: named, ...about } = whenAndWhere(start, item);
    const kind = toActivityKind(item.type);
    const speakers = [...item.speakers.map(({ name }) => name), ...item.guestSpeakers];
    return {
      ...{ id: String(item.id), label: named },
      fields: {
        ...about,
        kind: kind && kind !== "other" ? label(activityKindLabelKey(kind)) : null,
        speaker: joinNames(start.language, speakers),
      },
    };
  });
}

async function meals(start: Start): Promise<Subject[]> {
  const items = await scheduled(start, ({ type }) => isMealActivityKind(type));
  return items.map((item) => {
    const { label, title: headline, ...about } = whenAndWhere(start, item);
    return { id: String(item.id), label, fields: { headline, ...about } };
  });
}

/** As many as the activities of `schedule`. */
const ROWS = 6;

/** A row without its title is not drawn, and an activity would be missing without anybody noticing. */
function rowTitle(title: string, maxLength: number): string {
  if (title.length <= maxLength) return title;
  const words = title.slice(0, maxLength - 1).split(/\s+/);
  return `${(words.length > 1 ? words.slice(0, -1) : words).join(" ")}…`;
}

/** H47: each day of the public schedule, in parts when it does not fit in one piece. */
async function days(start: Start): Promise<Subject[]> {
  const items = (await scheduled(start, () => true)).toSorted((one, other) =>
    one.startsAt.localeCompare(other.startsAt),
  );
  const planned = items.map((item) => whenAndWhere(start, item));
  const maxLength = campaignTemplate("schedule")?.fieldMaxLength?.activity1 ?? 0;
  return [...new Set(planned.map(({ day }) => day))].flatMap((day) => {
    const all = planned.filter((item) => item.day === day);
    const size = Math.ceil(all.length / Math.ceil(all.length / ROWS));
    return Array.from({ length: Math.ceil(all.length / size) }, (_, part) => {
      const rows = all.slice(part * size, (part + 1) * size);
      const hours = [...new Set([rows[0]?.time, rows.at(-1)?.time])].join(" - ");
      return {
        ...{ id: `${day}-${part + 1}`, label: `${day}, ${hours}` },
        fields: {
          day,
          ...Object.fromEntries(
            rows.flatMap(({ title, time, place }, index) => [
              [`activity${index + 1}`, rowTitle(title, maxLength)],
              [`activity${index + 1}Time`, time],
              [`activity${index + 1}Place`, place],
            ]),
          ),
        },
      };
    });
  });
}

/** H60: only the results anybody can see. */
async function winners({ language }: Start): Promise<Subject[]> {
  const rows = await visibleWinnerRows(pool, null);
  const { rows: titles } = await pool.query<{ id: number; title: string }>(
    `SELECT id, COALESCE(NULLIF(title_i18n->>$2, ''), title) AS title
       FROM challenges WHERE id = ANY($1::int[])`,
    [rows.map(({ challengeId }) => challengeId), language],
  );
  return rows.map(({ challengeId, rank, repoId, repoName }) => {
    const prize = titles.find(({ id }) => id === challengeId)?.title ?? "";
    return {
      id: `${challengeId}-${repoId}`,
      label: `${repoName}, ${prize}`,
      fields: { project: repoName, prize, position: String(rank) },
    };
  });
}

const SUBJECTS: Record<string, (start: Start) => Promise<Subject[]>> = {
  activity: activities,
  meal: meals,
  schedule: days,
  winners,
};

/** #1420: nobody has to copy into a design what hackOS already knows. */
export async function templateStart(
  { templateId }: TemplateParams,
  { language, day }: TemplateStartQuery,
): Promise<CampaignTemplateStart> {
  const template = templateNamed(templateId);
  const edition = await readEventSettings(pool, "viewed");
  const planned = day && wallClockToInstant(`${day}T00:00`, edition.timezone);
  const from = planned ? new Date(planned).getTime() : Date.now();
  const start: Start = { language, edition, from };
  const subjects = (await SUBJECTS[template.id]?.(start)) ?? [];
  return {
    fields: fitting(template, ABOUT_EDITION[template.id]?.(start) ?? {}),
    subjects: subjects.map(
      (subject): CampaignTemplateSubject => ({
        ...subject,
        fields: fitting(template, subject.fields),
      }),
    ),
  };
}
