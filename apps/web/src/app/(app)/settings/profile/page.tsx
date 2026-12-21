"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId } from "react";
import { CertificatesPanel } from "@/components/certificates/certificates-panel";
import { SettingsLayout, SettingsSections } from "@/components/common/settings-layout";
import { CateringRsvpSection } from "@/components/onboarding/catering-rsvp";
import { ShareCard } from "@/components/onboarding/onboarding-steps";
import { PersonalDetails } from "@/components/profile/personal-details";
import { PublicProfileCard } from "@/components/profile/public-profile-card";
import { WalletSection } from "@/components/profile/wallet-section";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useSectionDirty } from "@/hooks/use-section-dirty";
import { useGithubReturn } from "@/lib/github-link";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";
import type { Me } from "@/lib/types";
import { ActiveDevices } from "./active-devices";
import { DangerZone } from "./danger-zone";
import { EmailRow } from "./email-card";
import { GithubRow } from "./github-row";
import { MentoringSection } from "./mentoring-section";
import { PasswordRow } from "./password-card";
import { ProfileRoles } from "./profile-roles";
import {
  type ProfileSectionId,
  type ProfileTabId,
  type TabDef,
  visibleProfileTabs,
} from "./profile-sections";

export default function ProfileSettingsPage() {
  const { me, isPureApplicant } = useSessionContext();
  if (!me) return null;
  return <ProfileSettings me={me} isPureApplicant={isPureApplicant} />;
}

/** Links saved before the sections were renamed open the same content. */
const LEGACY_TABS: Record<string, ProfileTabId> = {
  // The help desk settings live under Mentoring (H61).
  "help-desk": "mentoring",
  personal: "account",
  preferences: "account",
};

/**
 * Profile and account (H28, #1083) on the settings template (docs/ui-standard.md
 * §1 T4): what others see (Public profile, Mentoring), what is yours for the
 * event (RSVP, Wallet) and the account itself. `?tab=` opens one section beside
 * the section navigation; each editable section saves from the contextual save
 * bar, and leaving it with unsaved edits asks first.
 */
function ProfileSettings({ me, isPureApplicant }: { me: Me; isPureApplicant: boolean }) {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const helper = useOwnHelperProfile();
  const tabs = visibleProfileTabs(me, isPureApplicant, helper.data?.eligible === true);
  useGithubReturn();
  // The URL is the only source of truth, so there is nothing to write back (R003).
  const tab = searchParams.get("tab");
  const requested = (tab && LEGACY_TABS[tab]) ?? tab;
  const active = tabs.find((item) => item.id === requested) ?? null;
  const shown = active ?? tabs[0];
  const { onDirtyChange } = useSectionDirty(shown.id);

  function body(id: ProfileSectionId) {
    switch (id) {
      case "personal":
        return <PersonalDetails part="all" onDirtyChange={onDirtyChange} />;
      case "public":
        return me.hasEventAccess ? <PublicProfileCard onDirtyChange={onDirtyChange} /> : null;
      case "mentor":
        return <MentoringSection onDirtyChange={onDirtyChange} />;
      case "share":
        return <ShareCard hideTitle />;
      case "rsvp":
        return <CateringRsvpSection userId={me.id} onDirtyChange={onDirtyChange} />;
      case "passes":
        return <WalletSection />;
      case "certificates":
        return <CertificatesPanel />;
      case "security":
        return (
          <ul className="divide-y divide-border/60 border-y border-border/60">
            <EmailRow />
            <PasswordRow />
            <GithubRow />
          </ul>
        );
      case "devices":
        return <ActiveDevices />;
      case "roles":
        return <ProfileRoles me={me} />;
      case "legal":
        return (
          <nav aria-label={t("legalLinksLabel")} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link
              className="inline-flex min-h-(--target-min) items-center underline underline-offset-4"
              href="/terms"
            >
              {t("termsAndConditions")}
            </Link>
            <Link
              className="inline-flex min-h-(--target-min) items-center underline underline-offset-4"
              href="/privacy"
            >
              {t("privacyPolicy")}
            </Link>
          </nav>
        );
      case "danger":
        return <DangerZone />;
    }
  }

  const item = (tab: TabDef) => ({
    id: tab.id,
    label: t(tab.title),
    href: `/settings/profile?tab=${tab.id}`,
  });
  const groups = [
    { id: "profile", items: tabs.filter((tab) => tab.id !== "danger").map(item) },
    { id: "danger", items: tabs.filter((tab) => tab.id === "danger").map(item) },
  ].filter((group) => group.items.length > 0);

  return (
    <SettingsLayout
      wide={shown.id === "public" || shown.id === "account" || shown.id === "wallet"}
      title={t("myProfile")}
      groups={groups}
      active={active?.id ?? null}
      indexHref="/settings/profile"
    >
      {/* Keyed so a section's draft never survives into another. */}
      <SettingsSections
        key={shown.id}
        className={
          shown.id === "account" || shown.id === "wallet"
            ? "@3xl/settings:grid @3xl/settings:grid-cols-2 @3xl/settings:gap-(--page-section-gap) @3xl/settings:space-y-0"
            : undefined
        }
      >
        {shown.sections.map((section, index) => (
          <ProfilePart
            key={section.id}
            wide={index === 0 && (shown.id === "account" || shown.id === "wallet")}
            title={section.title && t(section.title)}
          >
            {body(section.id)}
          </ProfilePart>
        ))}
      </SettingsSections>
    </SettingsLayout>
  );
}

/**
 * One part of a profile section, titled above its content: the parts hold
 * wide content (passes, the share image, device lists), so they keep the
 * section's full width and one left edge instead of an annotation column.
 */
function ProfilePart({
  title,
  children,
  wide = false,
}: {
  title?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      data-enter=""
      className={
        wide
          ? "min-w-0 space-y-3 border-t pt-(--page-section-gap) first:border-t-0 first:pt-0 @3xl/settings:col-span-2"
          : "min-w-0 space-y-3 border-t pt-(--page-section-gap) first:border-t-0 first:pt-0"
      }
    >
      {title && (
        <h3 id={id} className="font-semibold text-sm">
          {title}
        </h3>
      )}
      {children}
    </section>
  );
}
