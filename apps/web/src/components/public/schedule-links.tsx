"use client";

import { useEffect } from "react";
import { CompanyMark } from "@/components/common/company-mark";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import { UserAvatar } from "@/components/common/user-avatar";
import { precomputeLogoColor } from "@/lib/company";
import { useLocale } from "@/lib/i18n";
import {
  type PublicScheduleItem,
  type ScheduleEnterprise,
  type ScheduleSpeaker,
  speakerCompanies,
} from "@/lib/logistics";
import { useSessionContext } from "@/lib/session";
import { cn } from "@/lib/utils";

type Links = Pick<PublicScheduleItem, "speakers" | "guestSpeakers" | "enterprises">;

/** Overlapping avatars with a "+N" overflow chip (H48): 1, 3 or 15 speakers take one line. */
export function SpeakerStack({
  speakers,
  guests = [],
  max = 4,
  className,
  large = false,
}: {
  speakers: ScheduleSpeaker[];
  /** H69: speakers without an account. */
  guests?: string[];
  max?: number;
  className?: string;
  /** Sits on a pill in the page background, for stacks drawn over colored blocks. */
  large?: boolean;
}) {
  const people = [
    ...speakers.map((s) => ({
      key: String(s.userId),
      userId: s.userId,
      name: s.name,
      image: s.avatarUrl,
    })),
    ...guests.map((name) => ({ key: `guest:${name}`, userId: undefined, name, image: null })),
  ];
  if (people.length === 0) return null;
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  const names = people.map((person) => person.name).join(", ");
  return (
    <span
      role="img"
      aria-label={names}
      title={names}
      className={cn(
        "inline-flex items-center -space-x-(--space-related)",
        large && "relative z-sticky rounded-full bg-background p-0.5",
        className,
      )}
    >
      {shown.map((person, i) => (
        <UserAvatar
          userId={person.userId}
          key={person.key}
          name={person.name}
          image={person.image}
          className="relative size-7 ring-2 ring-background"
          style={{ zIndex: shown.length - i + 1 }}
          decorative
        />
      ))}
      {rest > 0 && (
        <span
          aria-hidden="true"
          className="relative z-1 flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-secondary pl-2 text-xs leading-none font-semibold text-foreground tabular-nums ring-2 ring-background"
        >
          +{rest}
        </span>
      )}
    </span>
  );
}

/** Small company marks; the name stands in for a missing logo. */
export function CompanyMarks({
  enterprises,
  max = 3,
  className,
}: {
  enterprises: ScheduleEnterprise[];
  max?: number;
  className?: string;
}) {
  useEffect(() => {
    for (const e of enterprises) precomputeLogoColor(e.logoUrl);
  }, [enterprises]);
  if (enterprises.length === 0) return null;
  const shown = enterprises.slice(0, max);
  const rest = enterprises.length - shown.length;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      {shown.map((e) =>
        e.logoUrl ? (
          <SponsorLogo
            key={e.id}
            logoUrl={e.logoUrl}
            alt={e.name}
            className="h-4 w-auto max-w-16 object-contain"
            inset={false}
          />
        ) : (
          <span key={e.id} className="truncate text-xs">
            {e.name}
          </span>
        ),
      )}
      {rest > 0 && <span className="text-xs text-muted-foreground tabular-nums">+{rest}</span>}
    </span>
  );
}

/** Compact one-line summary for rows and blocks: speaker avatars (names in the tooltip), then company marks. */
export function ScheduleLinks({
  item,
  className,
  maxSpeakers,
}: {
  item: Links;
  className?: string;
  maxSpeakers?: number;
}) {
  const speakers = item.speakers ?? [];
  const guests = item.guestSpeakers ?? [];
  const enterprises = item.enterprises ?? [];
  if (speakers.length === 0 && guests.length === 0 && enterprises.length === 0) return null;
  return (
    <span
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-4 gap-y-(--space-related)",
        className,
      )}
    >
      <SpeakerStack speakers={speakers} guests={guests} max={maxSpeakers} />
      <CompanyMarks enterprises={enterprises} />
    </span>
  );
}

/**
 * Full speaker and company lists for an activity's detail (H48). Rows open the
 * person and company pages only for signed-in viewers: both reads need a session.
 */
export function ScheduleLinksDetail({ item }: { item: Links }) {
  const { t } = useLocale();
  const { status } = useSessionContext();
  const linked = status === "authenticated";
  const speakers = item.speakers ?? [];
  const guests = item.guestSpeakers ?? [];
  const enterprises = item.enterprises ?? [];
  useEffect(() => {
    for (const e of item.enterprises ?? []) precomputeLogoColor(e.logoUrl);
  }, [item.enterprises]);
  if (speakers.length === 0 && guests.length === 0 && enterprises.length === 0) return null;
  return (
    <>
      {speakers.length + guests.length > 0 && (
        <PageSection title={t("scheduleSpeakersLabel")}>
          <RowList>
            {speakers.map((s) => (
              <PageRow
                key={s.userId}
                href={linked ? `/people/${s.userId}` : null}
                title={s.name}
                subtitle={speakerCompanies(s)
                  .map((c) => c.name)
                  .join(", ")}
                leading={
                  <UserAvatar
                    userId={s.userId}
                    name={s.name}
                    image={s.avatarUrl}
                    className="size-10"
                    decorative
                  />
                }
              />
            ))}
            {guests.map((name) => (
              <PageRow
                key={name}
                href={null}
                title={name}
                leading={<UserAvatar name={name} image={null} className="size-10" decorative />}
              />
            ))}
          </RowList>
        </PageSection>
      )}
      {enterprises.length > 0 && (
        <PageSection title={t("scheduleCompaniesLabel")}>
          <RowList>
            {enterprises.map((e) => (
              <PageRow
                key={e.id}
                href={linked ? `/companies/${e.id}` : null}
                title={e.name}
                leading={<CompanyMark name={e.name} logoUrl={e.logoUrl} />}
              />
            ))}
          </RowList>
        </PageSection>
      )}
    </>
  );
}
