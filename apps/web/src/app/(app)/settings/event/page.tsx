"use client";

// H19, H24, H28, H42, H45, H47-H50, #932, #966, H8, H39: only event-wide configuration lives here;
// each category keeps its own capability and save scope.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { redirect, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { AuditHistory } from "@/components/audit/audit-history";
import { AccessDenied } from "@/components/common/access-denied";
import { SettingsLayout } from "@/components/common/settings-layout";
import { useSectionDirty } from "@/hooks/use-section-dirty";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { BrandTab } from "./brand-tab";
import { DatesTab } from "./dates-tab";
import { DiscordTab } from "./discord-tab";
import { EditionsTab } from "./editions-tab";
import { EventConfigProvider } from "./event-config-context";
import { EventTab } from "./event-tab";
import { InvitesTab } from "./invites-tab";
import { NotificationsTab } from "./notifications-tab";
import { OnboardingTab } from "./onboarding-tab";
import { ResetJudgingDataTab } from "./reset-judging-data-tab";
import { VenueTab } from "./venue-tab";
import { WalletTab } from "./wallet-tab";

// Grouped by what an organizer is trying to change, not by module.
const GROUPS = [
  {
    id: "general",
    label: "settingsGroupGeneral",
    categories: ["event", "dates", "venue", "brand", "notifications", "discord", "editions"],
  },
  { id: "participation", label: "settingsGroupParticipation", categories: ["onboarding"] },
  { id: "access", label: "settingsGroupAccess", categories: ["invites", "wallet"] },
  { id: "danger", label: undefined, categories: ["danger"] },
] as const;
type Category = (typeof GROUPS)[number]["categories"][number];
const CATEGORIES = GROUPS.flatMap((g) => g.categories) as Category[];

/** Links saved before sections were merged. */
const LEGACY_TABS: Record<string, Category> = {
  schedule: "dates",
  judging: "notifications",
  liveActivities: "notifications",
};

/** Old links to sections that moved to their object. */
function movedSection(tab: string | null, view: string | null): string | null {
  if (tab === "projects" || tab === "projectForm")
    return tab === "projectForm" || view === "form"
      ? "/projects/settings?tab=form"
      : "/projects/settings";
  if (tab === "presence") return "/certificates/settings?tab=presence";
  if (tab === "certificates") {
    if (view === null) return "/users?view=certificates";
    if (view === "issued") return "/certificates";
    return `/certificates/settings?tab=${view}`;
  }
  return null;
}

type SectionProps = { onDirtyChange: (dirty: boolean) => void };

const SECTIONS: Record<Category, (props: SectionProps) => ReactNode> = {
  event: ({ onDirtyChange }) => <EventTab view="general" onDirtyChange={onDirtyChange} />,
  editions: () => <EditionsTab />,
  dates: ({ onDirtyChange }) => <DatesTab onDirtyChange={onDirtyChange} />,
  venue: ({ onDirtyChange }) => <VenueTab onDirtyChange={onDirtyChange} />,
  brand: ({ onDirtyChange }) => <BrandTab onDirtyChange={onDirtyChange} />,
  wallet: ({ onDirtyChange }) => <WalletTab onDirtyChange={onDirtyChange} />,
  invites: () => <InvitesTab />,
  notifications: ({ onDirtyChange }) => <NotificationsTab onDirtyChange={onDirtyChange} />,
  discord: ({ onDirtyChange }) => <DiscordTab onDirtyChange={onDirtyChange} />,
  onboarding: ({ onDirtyChange }) => <OnboardingTab onDirtyChange={onDirtyChange} />,
  danger: () => <ResetJudgingDataTab />,
};

export default function EventSettingsPage() {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const canEvent = useCan(CAPABILITIES.EVENT_MANAGE);
  const canVenue = useCan(CAPABILITIES.VENUE_MANAGE);
  const canBrand = useCan(CAPABILITIES.BRAND_MANAGE);
  const canWallet = useCan(CAPABILITIES.WALLET_MANAGE);
  const canPresence = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const canInvites = useCan(CAPABILITIES.INVITES_MANAGE);
  const canJudging = useCan(CAPABILITIES.QUEUE_ADMIN);
  const canDanger = useCan(CAPABILITIES.ADMIN_ALL);
  const canReadEventConfig = canEvent || canVenue || canWallet || canPresence || canInvites;
  const canByCategory: Record<Category, boolean> = {
    event: canEvent,
    editions: canEvent,
    dates: canEvent || canPresence || canJudging,
    venue: canVenue,
    brand: canBrand,
    wallet: canWallet,
    invites: canInvites,
    notifications: canEvent || canJudging,
    discord: canEvent,
    onboarding: canEvent,
    danger: canDanger,
  };
  const visibleCategories = CATEGORIES.filter((c) => canByCategory[c]);
  const labels: Record<Category, string> = {
    event: t("eventTitle"),
    editions: t("editions"),
    dates: t("datesSettingsTitle"),
    venue: t("venueSectionTitle"),
    brand: t("brandSettingsTitle"),
    wallet: t("walletPassSectionTitle"),
    invites: t("invitesSectionTitle"),
    notifications: t("notificationsAutomationTitle"),
    discord: t("discord"),
    onboarding: t("onboardingSettingsTitle"),
    danger: t("dangerZone"),
  };

  // The URL is the only source of truth, so nothing writes back and loops (R003).
  const tab = searchParams.get("tab");
  const moved = movedSection(tab, searchParams.get("view"));
  const requested = (tab && LEGACY_TABS[tab]) ?? tab;
  const active = visibleCategories.find((c) => c === requested) ?? null;
  const shown = active ?? visibleCategories[0] ?? null;
  const { onDirtyChange } = useSectionDirty(shown);

  if (moved) redirect(moved);
  if (!shown) return <AccessDenied ask={t("noEventSettingsAccessDesc")} />;

  const groups = GROUPS.map((group) => ({
    id: group.id,
    label: group.label && t(group.label),
    items: group.categories
      .filter((c) => canByCategory[c])
      .map((c) => ({ id: c, label: labels[c], href: `/settings/event?tab=${c}` })),
  })).filter((group) => group.items.length > 0);

  return (
    <EventConfigProvider enabled={canReadEventConfig}>
      <SettingsLayout
        title={t("eventSettings")}
        groups={groups}
        active={active}
        indexHref="/settings/event"
      >
        {/* Keyed so a section's draft never survives into another. */}
        <div key={shown}>{SECTIONS[shown]({ onDirtyChange })}</div>
        <AuditHistory kind="settings" className="pt-(--space-within-section)" />
      </SettingsLayout>
    </EventConfigProvider>
  );
}
