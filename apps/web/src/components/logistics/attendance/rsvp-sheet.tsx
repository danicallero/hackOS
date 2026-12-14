"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleDashedIcon } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { EmptyState } from "@/components/common/empty-state";
import type { SheetScope } from "@/components/common/sponsor-sheet/scope";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { loadAllPages } from "@/lib/load-all-pages";
import { type RsvpAnswer, rsvpWhen } from "@/lib/rsvp";
import { useMe } from "@/lib/session";
import type { Tone } from "@/lib/tones";
import { PagedPeople, TABLE_FRAME } from "./paged-people";
import { groupNames, optionNames, type Person, personName, roleOptions } from "./people";

interface AskedItem {
  activityId: number;
  name: string;
  date: string;
  startsAt: string;
  isMeal: boolean;
  answer: RsvpAnswer | null;
}

export interface AskedPerson extends Person {
  items: AskedItem[];
}

export type AnswerState = RsvpAnswer | "unanswered";

/** Each state has its own glyph and words, so none depends on colour. */
export const ANSWER_STATES: Record<
  AnswerState,
  { label: MessageKey; tone: Tone; icon: typeof CheckCircleIcon }
> = {
  yes: { label: "rsvpYes", tone: "success", icon: CheckCircleIcon },
  no: { label: "rsvpNo", tone: "danger", icon: XCircleIcon },
  unsure: { label: "rsvpUnsure", tone: "warning", icon: QuestionIcon },
  unanswered: { label: "rsvpUnanswered", tone: "neutral", icon: CircleDashedIcon },
};

export const ANSWER_ORDER = Object.keys(ANSWER_STATES) as AnswerState[];

export const answerStates = (person: AskedPerson): AnswerState[] => [
  ...new Set(person.items.map((item) => item.answer ?? "unanswered")),
];

/** Every activity asked of somebody listed, in order, with their totals. */
export function askedActivities(people: readonly AskedPerson[]) {
  const byId = new Map<number, { item: AskedItem; totals: Record<AnswerState, number> }>();
  for (const item of people.flatMap((person) => person.items)) {
    const row = byId.get(item.activityId) ?? {
      item,
      totals: { yes: 0, no: 0, unsure: 0, unanswered: 0 },
    };
    row.totals[item.answer ?? "unanswered"] += 1;
    byId.set(item.activityId, row);
  }
  return [...byId.values()].sort((a, b) => a.item.startsAt.localeCompare(b.item.startsAt));
}

async function loadPeople(scope: SheetScope, signal?: AbortSignal): Promise<AskedPerson[]> {
  if (scope === "all")
    return loadAllPages(async (page) => {
      const { people, total } = await api.get<{ people: AskedPerson[]; total: number }>(
        "/api/logistics/rsvps/people",
        { signal, query: page },
      );
      return { items: people, total };
    });
  const { members } = await api.get<{ members: Omit<AskedPerson, "roles" | "enterprises">[] }>(
    `/api/enterprises/${scope.enterpriseId}/rsvps`,
    { signal },
  );
  return members.map((member) => ({ ...member, roles: [], enterprises: [] }));
}

/** Who is asked what: everybody for the organization, one company's members for a representative (H43, H55). */
export function useAskedPeople(scope: SheetScope | null, enabled: boolean) {
  const all = scope === "all";
  return useLiveQuery(
    (signal) => loadPeople(scope ?? "all", signal),
    domainScope(all ? SSE_TOPICS.LOGISTICS : SSE_TOPICS.SPONSORS),
    [all ? EVENTS.LOGISTICS_RSVP_UPDATED : EVENTS.DOMAIN_CHANGED],
    {
      enabled: enabled && scope !== null,
      resourceKey: ["rsvp-people", scope === null || all ? "all" : scope.enterpriseId],
    },
  );
}

const STICKY = "sticky left-0 z-10";
const STICKY_ROW = `${STICKY} bg-shell transition-colors group-hover/person:bg-[color-mix(in_srgb,var(--muted)_50%,var(--color-shell))]`;

/** People by activity, read-only, with the totals of everyone listed on top. */
export function RsvpSheet({ people }: { people: AskedPerson[] }) {
  const { t, language } = useLocale();
  const me = useMe();
  const activities = askedActivities(people);
  if (activities.length === 0) return <EmptyState title={t("rsvpNoAskedActivities")} />;
  const ownFirst = [...people].sort(
    (a, b) => Number(b.userId === me?.id) - Number(a.userId === me?.id),
  );

  return (
    <PagedPeople people={ownFirst}>
      {(page) => (
        <div className={TABLE_FRAME}>
          <Table>
            <TableCaption className="sr-only">{t("sponsorRsvpActivities")}</TableCaption>
            <TableHeader>
              <TableRow className="border-b-0! bg-muted hover:bg-muted">
                <TableHead
                  scope="col"
                  className={`${STICKY} min-w-36 bg-muted pl-4 align-bottom py-2 md:min-w-60`}
                >
                  {t("columnPerson")}
                </TableHead>
                {activities.map(({ item }) => (
                  <TableHead
                    key={item.activityId}
                    scope="col"
                    className="h-auto min-w-36 whitespace-normal py-2 align-bottom"
                  >
                    <span className="block wrap-anywhere">{item.name}</span>
                    <span className="block font-normal text-muted-foreground text-xs tabular-nums">
                      {rsvpWhen(item, language)}
                    </span>
                  </TableHead>
                ))}
              </TableRow>
              <TableRow className="bg-muted hover:bg-muted">
                <TableHead
                  scope="row"
                  className={`${STICKY} h-auto bg-muted pt-1 pb-2.5 pl-4 align-top font-normal text-muted-foreground`}
                >
                  {t("sponsorRsvpTotal")}
                </TableHead>
                {activities.map(({ item, totals }) => (
                  <TableCell key={item.activityId} className="pt-1 pb-2.5 align-top">
                    <span className="grid w-fit grid-cols-2 gap-x-4 gap-y-1">
                      {ANSWER_ORDER.map((state) => (
                        <Answer key={state} state={state} count={totals[state]} />
                      ))}
                    </span>
                  </TableCell>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.map((person) => {
                const own = person.userId === me?.id;
                const answers = new Map(person.items.map((item) => [item.activityId, item.answer]));
                const context = [
                  optionNames(roleOptions(person, t)),
                  groupNames(person.enterprises),
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <TableRow key={person.userId} className="group/person">
                    <TableHead
                      scope="row"
                      className={`${STICKY_ROW} h-14 whitespace-normal py-2 pl-4`}
                    >
                      <span className="flex items-center gap-2">
                        <UserAvatar
                          decorative
                          name={personName(person)}
                          userId={person.userId}
                          image={null}
                          className="size-7 max-md:hidden"
                        />
                        <span className="min-w-0">
                          <span className="block break-words">{personName(person)}</span>
                          {context && (
                            <span className="block font-normal text-muted-foreground text-xs wrap-anywhere">
                              {context}
                            </span>
                          )}
                          {own && (
                            <span className="flex gap-2 font-normal text-muted-foreground text-xs">
                              {t("sponsorRsvpYou")}
                              <Link
                                href="/settings/profile?tab=attendance"
                                className="text-foreground underline underline-offset-2"
                              >
                                {t("sponsorRsvpChangeMine")}
                              </Link>
                            </span>
                          )}
                        </span>
                      </span>
                    </TableHead>
                    {activities.map(({ item }) => {
                      const answer = answers.get(item.activityId);
                      return (
                        <TableCell key={item.activityId}>
                          {answer === undefined ? (
                            <span className="text-muted-foreground">
                              <span aria-hidden="true">—</span>
                              <span className="sr-only">{t("sponsorRsvpNotAsked")}</span>
                            </span>
                          ) : (
                            <Answer state={answer ?? "unanswered"} />
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </PagedPeople>
  );
}

/** A person's answer in words; with `count`, how many gave it, named for screen readers. */
function Answer({ state, count }: { state: AnswerState; count?: number }) {
  const { t } = useLocale();
  const { label, tone, icon: Icon } = ANSWER_STATES[state];
  return (
    <StatusBadge
      tone={tone}
      icon={<Icon aria-hidden="true" weight={state === "unanswered" ? "regular" : "fill"} />}
    >
      {count === undefined ? (
        t(label)
      ) : (
        <span title={t(label)} className="tabular-nums">
          <span className="sr-only">{t(label)} </span>
          {count}
        </span>
      )}
    </StatusBadge>
  );
}
