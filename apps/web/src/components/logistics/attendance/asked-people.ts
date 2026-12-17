import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import type { AskedActivity, Member } from "@/components/logistics/rsvp-matrix";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { loadAllPages } from "@/lib/load-all-pages";
import type { RsvpSummary } from "@/lib/rsvp";
import type { Person } from "./people";

export type AskedPerson = Person & Member;

export interface AskedPeople {
  people: AskedPerson[];
  activities: RsvpSummary[];
}

async function loadAskedPeople(signal?: AbortSignal): Promise<AskedPeople> {
  const [people, { activities }] = await Promise.all([
    loadAllPages((page) =>
      api
        .get<{ people: AskedPerson[]; total: number }>("/api/logistics/rsvps/people", {
          signal,
          query: page,
        })
        .then(({ people, total }) => ({ items: people, total })),
    ),
    api.get<{ activities: RsvpSummary[] }>("/api/logistics/rsvps", { signal }),
  ]);
  return { people, activities };
}

/** Everybody who is asked an RSVP, and what each activity adds up to (logistics:stats). */
export const useAskedPeople = (enabled: boolean) =>
  useLiveQuery(
    loadAskedPeople,
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_RSVP_UPDATED],
    { enabled, resourceKey: ["logistics", "rsvp-people"] },
  );

/** Activities that ask for attendance and reach nobody, which no person's answers reveal. */
export const activitiesAskingNobody = (
  activities: readonly RsvpSummary[],
  asked: readonly AskedActivity[],
  language: string,
): AskedActivity[] => {
  const listed = new Set(asked.map(({ item }) => item.activityId));
  return activities
    .filter(({ activityId }) => !listed.has(activityId))
    .map(({ activityId, name, nameI18n, startsAt, isMeal }) => ({
      item: { activityId, name: nameI18n[language] || name, date: startsAt, startsAt, isMeal },
      totals: { yes: 0, no: 0, unsure: 0, unanswered: 0 },
    }));
};
