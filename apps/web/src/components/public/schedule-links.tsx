"use client";

import { useEffect } from "react";
import { AvatarStack } from "@/components/common/avatar-stack";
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

/** H48. Always inside a row or block that opens the activity, where every speaker is listed. */
export function SpeakerStack({
  speakers,
  guests = [],
  max,
  large = false,
}: {
  speakers: ScheduleSpeaker[];
  /** H69: speakers without an account. */
  guests?: string[];
  max?: number;
  /** Sits on a pill in the page background, for stacks drawn over colored blocks. */
  large?: boolean;
}) {
  const { t } = useLocale();
  return (
    <AvatarStack
      nested
      label={t("scheduleSpeakersLabel")}
      max={max}
      people={[
        ...speakers.map((speaker) => ({
          key: speaker.userId,
          userId: speaker.userId,
          name: speaker.name,
          image: speaker.avatarUrl,
        })),
        ...guests.map((name) => ({ key: `guest:${name}`, name, image: null })),
      ]}
      className={large ? "relative z-sticky rounded-full bg-background p-0.5" : undefined}
    />
  );
}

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
      {rest > 0 && <span className="type-meta tabular-nums">+{rest}</span>}
    </span>
  );
}

export function ScheduleLinks({ item, className }: { item: Links; className?: string }) {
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
      <SpeakerStack speakers={speakers} guests={guests} />
      <CompanyMarks enterprises={enterprises} />
    </span>
  );
}

/** H48. Person and company pages link only for signed-in viewers: both reads need a session. */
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
