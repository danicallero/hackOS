"use client";

import { CheckCircleIcon } from "@phosphor-icons/react/dist/csr/CheckCircle";
import { CircleDashedIcon } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { QuestionIcon } from "@phosphor-icons/react/dist/csr/Question";
import { XCircleIcon } from "@phosphor-icons/react/dist/csr/XCircle";
import Link from "next/link";
import { TOTALS_ROW } from "@/components/common/data-table";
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
export interface RsvpCompany {
  id: number;
  name: string | null;
  members: Member[];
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

export const STICKY = "sticky left-0 z-raised bg-shell";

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

/** People by activity, read-only (H43, H55). */
export function RsvpMatrix({ companies }: { companies: RsvpCompany[] }) {
  const { t } = useLocale();
  const me = useMe();
  const activities = askedActivities(companies.flatMap((company) => company.members));
  if (activities.length === 0) return <EmptyState art="list" title={t("rsvpNoAskedActivities")} />;

  return (
    <Table>
      <TableCaption className="sr-only">{t("sponsorRsvpActivities")}</TableCaption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col" className={cn(STICKY, "min-w-36 md:w-64")}>
            {t("membersTitle")}
          </TableHead>
          {activities.map(({ item }) => (
            <TableHead
              key={item.activityId}
              scope="col"
              className="h-auto min-w-32 whitespace-normal py-2 align-bottom"
            >
              <ActivityName item={item} />
            </TableHead>
          ))}
        </TableRow>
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
          {ownFirst(company.members, me?.id).map((member) => (
            <TableRow key={member.userId} className="hover:bg-transparent">
              <TableHead scope="row" className={cn(STICKY, "h-14 whitespace-normal py-2")}>
                <PersonCell member={member} />
              </TableHead>
              {activities.map(({ item }) => (
                <TableCell key={item.activityId}>
                  <AnswerCell member={member} activityId={item.activityId} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      ))}
      <TableFooter className={TOTALS_ROW}>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="row" className={cn(STICKY, "h-auto bg-muted py-2.5 align-top")}>
            {t("sponsorRsvpTotal")}
          </TableHead>
          {activities.map(({ item, totals }) => (
            <TableCell key={item.activityId} className="py-2.5 align-top">
              <CompactTotals totals={totals} />
            </TableCell>
          ))}
        </TableRow>
      </TableFooter>
    </Table>
  );
}

export function ActivityName({ item }: { item: AskedActivity["item"] }) {
  const { language } = useLocale();
  return (
    <>
      <span className="block wrap-anywhere">{item.name}</span>
      <span className="block whitespace-nowrap font-normal text-muted-foreground text-xs tabular-nums">
        {rsvpWhen(item, language)}
      </span>
    </>
  );
}

/** A person's name, with the link to change the viewer's own answers when they were asked any. */
export function PersonCell({ member, description }: { member: Member; description?: string }) {
  const { t } = useLocale();
  const me = useMe();
  return (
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
        {member.userId === me?.id && (
          <span className="block font-normal text-muted-foreground text-xs">
            {t("sponsorRsvpYou")}
            {member.items.length > 0 && (
              <Link
                href="/settings/profile?tab=attendance"
                className="block text-foreground underline underline-offset-2"
              >
                {t("sponsorRsvpChangeMine")}
              </Link>
            )}
          </span>
        )}
      </span>
    </span>
  );
}

/** Only a given answer is drawn: blank cells stay blank (docs/ui-standard.md §3), named for screen readers. */
export function AnswerCell({ member, activityId }: { member: Member; activityId: number }) {
  const { t } = useLocale();
  const item = member.items.find((candidate) => candidate.activityId === activityId);
  if (item?.answer) return <Answer state={item.answer} />;
  return <span className="sr-only">{t(item ? "rsvpUnanswered" : "sponsorRsvpNotAsked")}</span>;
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
      className={className}
      icon={<Icon aria-hidden="true" weight={state === "unanswered" ? "regular" : "fill"} />}
    >
      {children}
    </StatusBadge>
  );
}

function Answer({ state }: { state: AnswerState }) {
  const { t } = useLocale();
  return <AnswerBadge state={state}>{t(ANSWER_STATES[state].label)}</AnswerBadge>;
}

/** The answers an activity has, each with its count and name; a state nobody is in takes no line. */
export function CompactTotals({ totals }: { totals: AskedActivity["totals"] }) {
  const { t } = useLocale();
  return (
    <span className="flex flex-col gap-1">
      {ANSWER_ORDER.filter((state) => totals[state] > 0).map((state) => (
        <AnswerBadge key={state} state={state} className="whitespace-nowrap">
          <span className="tabular-nums">{totals[state]}</span> {t(ANSWER_STATES[state].label)}
        </AnswerBadge>
      ))}
    </span>
  );
}
