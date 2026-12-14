"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection, RowList } from "@/components/common/page-section";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveQuery } from "@/hooks/use-live-query";
import { rsvpSaveErrorKey } from "@/hooks/use-rsvps";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type RsvpAnswer, type RsvpItem, rsvpWhen } from "@/lib/rsvp";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";

type MemberItem = RsvpItem & { startsAt: string };

interface Member {
  userId: number;
  name: string | null;
  surname: string | null;
  dietary: {
    intolerances: Array<{ id: number; label: Partial<Record<Language, string>> }>;
    notes: string | null;
  } | null;
  items: MemberItem[];
}

const memberName = (member: Member) => [member.name, member.surname].filter(Boolean).join(" ");

/** Every activity asked of somebody in the company, with this company's headcount. */
export function companyActivities(members: Member[]) {
  const byId = new Map<
    number,
    { item: MemberItem; yes: number; no: number; unsure: number; open: number }
  >();
  for (const item of members.flatMap((member) => member.items)) {
    const row = byId.get(item.activityId) ?? { item, yes: 0, no: 0, unsure: 0, open: 0 };
    if (item.answer === "yes") row.yes += 1;
    else if (item.answer === "no") row.no += 1;
    else if (item.answer === "unsure") row.unsure += 1;
    else row.open += 1;
    byId.set(item.activityId, row);
  }
  return [...byId.values()].sort((a, b) => a.item.startsAt.localeCompare(b.item.startsAt));
}

/** The company's members, their answers and dietary restrictions (H43, H55). */
export function RsvpTab({ enterpriseId }: { enterpriseId: number }) {
  const { t, language } = useLocale();
  const { data, error, refetch } = useLiveQuery(
    (signal) =>
      api.get<{ members: Member[] }>(`/api/enterprises/${enterpriseId}/rsvps`, { signal }),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "rsvps"] },
  );

  if (!data) {
    if (!error) return <Skeleton className="h-48 w-full" />;
    const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadRsvps"))}
        onRetry={transient ? () => void refetch() : undefined}
      />
    );
  }
  const activities = companyActivities(data.members);
  if (activities.length === 0) return <EmptyState title={t("rsvpNoItems")} />;

  return (
    <div className="space-y-8">
      <PageSection title={t("sponsorRsvpActivities")}>
        <RowList>
          {activities.map(({ item, yes, no, unsure, open }) => (
            <div
              key={item.activityId}
              className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 py-2.5"
            >
              <span className="min-w-0">
                <span className="block font-medium wrap-anywhere">{item.name}</span>
                <span className="text-muted-foreground text-sm tabular-nums">
                  {rsvpWhen(item, language)}
                </span>
              </span>
              <dl className="flex flex-wrap gap-x-4 text-sm tabular-nums">
                {(
                  [
                    [t("rsvpYes"), yes],
                    [t("rsvpNo"), no],
                    ...(unsure > 0 ? [[t("rsvpUnsure"), unsure] as const] : []),
                    [t("rsvpUnanswered"), open],
                  ] as const
                ).map(([label, count]) => (
                  <div key={label} className="flex items-baseline gap-1.5">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-semibold">{count}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </RowList>
      </PageSection>
      <PageSection title={t("membersTitle")}>
        <RowList>
          {data.members.map((member) => (
            <MemberRow
              key={member.userId}
              enterpriseId={enterpriseId}
              member={member}
              onSaved={() => refetch()}
            />
          ))}
        </RowList>
      </PageSection>
    </div>
  );
}

function MemberRow({
  enterpriseId,
  member,
  onSaved,
}: {
  enterpriseId: number;
  member: Member;
  onSaved: () => unknown;
}) {
  const { t, language } = useLocale();
  const [open, setOpen] = useState(false);
  const restrictions = [
    member.dietary?.intolerances
      .map((i) => i.label[language] ?? i.label.en ?? i.label.es)
      .join(", "),
    member.dietary?.notes,
  ].filter(Boolean);
  const unanswered = member.items.filter((item) => item.answer === null).length;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        disabled={member.items.length === 0}
        className="row-link group flex min-h-12 w-full items-center gap-3 py-2.5 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium wrap-anywhere">{memberName(member)}</span>
          {restrictions.map((text) => (
            <span key={text} className="block text-muted-foreground text-sm wrap-anywhere">
              {text}
            </span>
          ))}
        </span>
        {unanswered > 0 && (
          <span className="shrink-0 text-muted-foreground text-sm tabular-nums">
            {t("rsvpUnanswered")}: {unanswered}
          </span>
        )}
        <CaretDownIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="pb-2 md:pl-4">
          {member.items.map((item) => (
            <AnswerRow
              key={item.activityId}
              path={`/api/enterprises/${enterpriseId}/rsvps/${member.userId}/${item.activityId}`}
              item={item}
              person={memberName(member)}
              onSaved={onSaved}
            />
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

function AnswerRow({
  path,
  item,
  person,
  onSaved,
}: {
  path: string;
  item: MemberItem;
  person: string;
  onSaved: () => unknown;
}) {
  const { t, language } = useLocale();
  const [pending, setPending] = useState<RsvpAnswer | null>(null);

  async function answer(value: string) {
    setPending(value as RsvpAnswer);
    try {
      await api.put(path, { answer: value });
    } catch (error) {
      toast.error(t(rsvpSaveErrorKey(error)), t("toastSaveRsvps"));
    } finally {
      await onSaved();
      setPending(null);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2">
      <span className="min-w-0 flex-1 basis-40">
        <span className="block text-sm wrap-anywhere">{item.name}</span>
        <span className="block text-muted-foreground text-xs tabular-nums">
          {rsvpWhen(item, language)}
        </span>
        {item.locked && (
          <span className="block text-muted-foreground text-xs">{t("rsvpClosed")}</span>
        )}
      </span>
      <Select
        value={pending ?? item.answer ?? ""}
        onValueChange={answer}
        disabled={item.locked || pending !== null}
      >
        <SelectTrigger size="sm" className="w-40" aria-label={`${person}: ${item.name}`}>
          <SelectValue placeholder={t("rsvpUnanswered")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="yes">{t("rsvpYes")}</SelectItem>
          <SelectItem value="no">{t("rsvpNo")}</SelectItem>
          <SelectItem value="unsure">{t("rsvpUnsure")}</SelectItem>
        </SelectContent>
      </Select>
    </li>
  );
}
