"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleDashedIcon } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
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
import { type MessageKey, useLocale } from "@/lib/i18n";
import { type RsvpAnswer, rsvpWhen } from "@/lib/rsvp";
import { useMe } from "@/lib/session";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

export interface MemberItem {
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

/** `name` is null where the page is not divided by company. */
export interface RsvpCompany<M extends Member = Member> {
  id: number;
  name: string | null;
  members: M[];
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

export interface AskedActivity {
  item: Omit<MemberItem, "answer">;
  totals: Record<AnswerState, number>;
}

const STICKY = "sticky left-0 z-10 bg-shell";

export const ownFirst = <M extends Member>(members: readonly M[], ownId: number | undefined) =>
  [...members].sort((a, b) => Number(b.userId === ownId) - Number(a.userId === ownId));

export const memberName = (member: Pick<Member, "name" | "surname">) =>
  [member.name, member.surname].filter(Boolean).join(" ");

/** Every activity asked of somebody listed, in order, with their totals; each person counts once. */
export function askedActivities(members: readonly Member[]): AskedActivity[] {
  const byId = new Map<number, AskedActivity>();
  const people = new Map(members.map((member) => [member.userId, member]));
  for (const item of [...people.values()].flatMap((member) => member.items)) {
    const row = byId.get(item.activityId) ?? {
      item,
      totals: { yes: 0, no: 0, unsure: 0, unanswered: 0 },
    };
    row.totals[item.answer ?? "unanswered"] += 1;
    byId.set(item.activityId, row);
  }
  return [...byId.values()].sort((a, b) => a.item.startsAt.localeCompare(b.item.startsAt));
}

/**
 * People by activity, read-only (H43, H55). `summary` suits a long list: it puts
 * the totals under the activity names, over everyone rather than the page shown.
 */
export function RsvpMatrix<M extends Member>({
  companies,
  summary,
}: {
  companies: RsvpCompany<M>[];
  summary?: {
    activities: AskedActivity[];
    /** Who the person is, under their name. */
    describe: (member: M) => string;
    detail: (activityId: number) => React.ReactNode;
  };
}) {
  const { t, language } = useLocale();
  const me = useMe();
  const activities =
    summary?.activities ?? askedActivities(companies.flatMap((company) => company.members));
  if (activities.length === 0) return <EmptyState title={t("rsvpNoAskedActivities")} />;
  const inset = summary && "pl-4";

  return (
    <Table>
      <TableCaption className="sr-only">{t("sponsorRsvpActivities")}</TableCaption>
      <TableHeader className={cn(summary && "bg-muted")}>
        <TableRow className={cn("hover:bg-transparent", summary && "border-b-0!")}>
          <TableHead
            scope="col"
            className={cn(
              STICKY,
              "min-w-36 md:w-64",
              summary && "bg-muted py-2 pl-4 align-bottom md:min-w-56",
            )}
          >
            {t(summary ? "columnPerson" : "membersTitle")}
          </TableHead>
          {activities.map(({ item }) => (
            <TableHead
              key={item.activityId}
              scope="col"
              className={cn(
                "h-auto min-w-32 whitespace-normal py-2 align-bottom",
                summary && "min-w-36",
              )}
            >
              <span className="block wrap-anywhere">{item.name}</span>
              <span className="block font-normal text-muted-foreground text-xs tabular-nums">
                {rsvpWhen(item, language)}
              </span>
            </TableHead>
          ))}
        </TableRow>
        {summary && (
          <TableRow className="hover:bg-transparent">
            <TableHead
              scope="row"
              className={cn(
                STICKY,
                "h-auto bg-muted pt-1 pb-2.5 pl-4 align-top font-normal text-muted-foreground",
              )}
            >
              {t("sponsorRsvpTotal")}
            </TableHead>
            {activities.map(({ item, totals }) => (
              <TableCell key={item.activityId} className="space-y-1 pt-1 pb-2.5 align-top">
                <span className="grid w-fit grid-cols-2 gap-x-4 gap-y-1">
                  {ANSWER_ORDER.map((state) => (
                    <CompactTotal key={state} state={state} count={totals[state]} />
                  ))}
                </span>
                {summary.detail(item.activityId)}
              </TableCell>
            ))}
          </TableRow>
        )}
      </TableHeader>
      {companies.map((company) => (
        <TableBody key={company.id} className="border-b">
          {company.name !== null && (
            <TableRow className="hover:bg-transparent">
              <TableHead scope="rowgroup" colSpan={activities.length + 1} className="bg-muted/50">
                <span className="sticky left-2">{company.name}</span>
              </TableHead>
            </TableRow>
          )}
          {ownFirst(company.members, me?.id).map((member) => {
            const own = member.userId === me?.id;
            const answers = new Map(member.items.map((item) => [item.activityId, item.answer]));
            const description = summary?.describe(member);
            return (
              <TableRow key={member.userId} className="hover:bg-transparent">
                <TableHead scope="row" className={cn(STICKY, "h-14 whitespace-normal py-2", inset)}>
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
                      {description && (
                        <span className="block font-normal text-muted-foreground text-xs wrap-anywhere">
                          {description}
                        </span>
                      )}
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
      ))}
      {!summary && (
        <TableFooter className="border-t-0 bg-transparent">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="row" className={cn(STICKY, "py-2 align-top")}>
              {t("sponsorRsvpTotal")}
            </TableHead>
            {activities.map(({ item, totals }) => (
              <TableCell key={item.activityId} className="py-2 align-top tabular-nums">
                <span className="flex flex-col gap-1">
                  {ANSWER_ORDER.filter(
                    (state) => state === "yes" || state === "no" || totals[state] > 0,
                  ).map((state) => (
                    <Answer key={state} state={state} count={totals[state]} />
                  ))}
                </span>
              </TableCell>
            ))}
          </TableRow>
        </TableFooter>
      )}
    </Table>
  );
}

function AnswerBadge({
  state,
  className,
  children,
}: {
  state: AnswerState;
  className?: string;
  children: React.ReactNode;
}) {
  const { tone, icon: Icon } = ANSWER_STATES[state];
  return (
    <StatusBadge
      tone={tone}
      icon={<Icon aria-hidden="true" weight={state === "unanswered" ? "regular" : "fill"} />}
      className={className}
    >
      {children}
    </StatusBadge>
  );
}

function Answer({ state, count }: { state: AnswerState; count?: number }) {
  const { t } = useLocale();
  return (
    <AnswerBadge state={state} className={count === undefined ? undefined : "whitespace-nowrap"}>
      {t(ANSWER_STATES[state].label)}
      {count !== undefined && <strong className="font-semibold"> {count}</strong>}
    </AnswerBadge>
  );
}

/** The glyph alone, which the cells below spell out; named for screen readers and on hover. */
function CompactTotal({ state, count }: { state: AnswerState; count: number }) {
  const { t } = useLocale();
  const label = t(ANSWER_STATES[state].label);
  return (
    <AnswerBadge state={state}>
      <span title={label} className="tabular-nums">
        <span className="sr-only">{label} </span>
        {count}
      </span>
    </AnswerBadge>
  );
}
