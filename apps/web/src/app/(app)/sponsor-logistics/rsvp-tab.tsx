"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleDashedIcon } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { type RsvpAnswer, rsvpWhen } from "@/lib/rsvp";
import { useMe } from "@/lib/session";
import type { Tone } from "@/lib/tones";

interface MemberItem {
  activityId: number;
  name: string;
  date: string;
  startsAt: string;
  isMeal: boolean;
  answer: RsvpAnswer | null;
}

export interface Member {
  userId: number;
  name: string | null;
  surname: string | null;
  items: MemberItem[];
}

type State = RsvpAnswer | "unanswered";

/** Each state has its own glyph and words, so none depends on colour. */
const STATES: Record<State, { label: MessageKey; tone: Tone; icon: typeof CheckCircleIcon }> = {
  yes: { label: "rsvpYes", tone: "success", icon: CheckCircleIcon },
  no: { label: "rsvpNo", tone: "danger", icon: XCircleIcon },
  unsure: { label: "rsvpUnsure", tone: "warning", icon: QuestionIcon },
  unanswered: { label: "rsvpUnanswered", tone: "neutral", icon: CircleDashedIcon },
};

const STICKY = "sticky left-0 z-10 bg-shell";

const memberName = (member: Member) => [member.name, member.surname].filter(Boolean).join(" ");

/** Every activity asked of somebody in the company, in order, with this company's totals. */
export function companyActivities(members: Member[]) {
  const byId = new Map<number, { item: MemberItem; totals: Record<State, number> }>();
  for (const item of members.flatMap((member) => member.items)) {
    const row = byId.get(item.activityId) ?? {
      item,
      totals: { yes: 0, no: 0, unsure: 0, unanswered: 0 },
    };
    row.totals[item.answer ?? "unanswered"] += 1;
    byId.set(item.activityId, row);
  }
  return [...byId.values()].sort((a, b) => a.item.startsAt.localeCompare(b.item.startsAt));
}

/** The company's members by activity, read-only (H43, H55). */
export function RsvpTab({ enterpriseId }: { enterpriseId: number }) {
  const { t } = useLocale();
  const { data, error, refetch } = useLiveQuery(
    (signal) =>
      api.get<{ members: Member[] }>(`/api/enterprises/${enterpriseId}/rsvps`, { signal }),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "rsvps"] },
  );

  if (!data) {
    if (!error) {
      return (
        <div className="space-y-2">
          {["head", "one", "two", "three", "four"].map((row) => (
            <Skeleton key={row} className="h-11 w-full" />
          ))}
        </div>
      );
    }
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadRsvps"))}
        onRetry={transient ? () => void refetch() : undefined}
      />
    );
  }
  return <RsvpMatrix members={data.members} />;
}

export function RsvpMatrix({ members }: { members: Member[] }) {
  const { t, language } = useLocale();
  const me = useMe();
  const activities = companyActivities(members);
  if (activities.length === 0) return <EmptyState title={t("rsvpNoAskedActivities")} />;
  const ownFirst = [...members].sort(
    (a, b) => Number(b.userId === me?.id) - Number(a.userId === me?.id),
  );

  return (
    <Table>
      <TableCaption className="sr-only">{t("sponsorRsvpActivities")}</TableCaption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className={`${STICKY} min-w-36 md:w-64`}>
            {t("membersTitle")}
          </TableHead>
          {activities.map(({ item }) => (
            <TableHead
              key={item.activityId}
              scope="col"
              className="h-auto min-w-32 whitespace-normal py-2 align-bottom"
            >
              <span className="block wrap-anywhere">{item.name}</span>
              <span className="block font-normal text-muted-foreground text-xs tabular-nums">
                {rsvpWhen(item, language)}
              </span>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {ownFirst.map((member) => {
          const own = member.userId === me?.id;
          const answers = new Map(member.items.map((item) => [item.activityId, item.answer]));
          return (
            <TableRow key={member.userId} className="hover:bg-transparent">
              <TableHead scope="row" className={`${STICKY} h-14 whitespace-normal py-2`}>
                <span className="flex items-center gap-2">
                  <UserAvatar
                    decorative
                    name={memberName(member)}
                    userId={member.userId}
                    image={null}
                    className="size-7 max-md:hidden"
                  />
                  <span className="min-w-0">
                    <span className="block break-words">{memberName(member)}</span>
                    {own && (
                      <span className="block font-normal text-muted-foreground text-xs">
                        {t("sponsorRsvpYou")}
                        <Link
                          href="/settings/profile?tab=attendance"
                          className="block text-foreground underline underline-offset-2"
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
      <TableFooter className="bg-transparent">
        <TableRow className="hover:bg-transparent">
          <TableHead scope="row" className={`${STICKY} py-2 align-top`}>
            {t("sponsorRsvpTotal")}
          </TableHead>
          {activities.map(({ item, totals }) => (
            <TableCell key={item.activityId} className="py-2 align-top tabular-nums">
              <span className="flex flex-col gap-1">
                {(Object.keys(STATES) as State[])
                  .filter((state) => state === "yes" || state === "no" || totals[state] > 0)
                  .map((state) => (
                    <Answer key={state} state={state} count={totals[state]} />
                  ))}
              </span>
            </TableCell>
          ))}
        </TableRow>
      </TableFooter>
    </Table>
  );
}

function Answer({ state, count }: { state: State; count?: number }) {
  const { t } = useLocale();
  const { label, tone, icon: Icon } = STATES[state];
  return (
    <StatusBadge
      tone={tone}
      icon={<Icon aria-hidden="true" weight={state === "unanswered" ? "regular" : "fill"} />}
      className={count === undefined ? undefined : "whitespace-nowrap"}
    >
      {t(label)}
      {count !== undefined && <strong className="font-semibold"> {count}</strong>}
    </StatusBadge>
  );
}
