"use client";

// Event configuration navigation (H19, H24, H28, H42, H45, H47-H50, #932, #966):
// `/settings/event` is a plain list of the sections the caller may manage;
// `?tab=<section>` opens one section with a back control. The app sidebar is
// the only vertical navigation, and a section's own views stay horizontal.
//
// Each category retains its own capability and save scope (H8, H39).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/csr/FolderSimple";
import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { SealCheckIcon } from "@phosphor-icons/react/dist/csr/SealCheck";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { TagIcon } from "@phosphor-icons/react/dist/csr/Tag";
import { WalletIcon } from "@phosphor-icons/react/dist/csr/Wallet";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useCallback, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { Row, RowGroup } from "@/components/common/form-rows";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { CertificatesTab } from "./certificates-tab";
import { DatesTab } from "./dates-tab";
import { EditionsTab } from "./editions-tab";
import { EventConfigProvider } from "./event-config-context";
import { EventTab } from "./event-tab";
import { InvitesTab } from "./invites-tab";
import { NotificationsTab } from "./notifications-tab";
import { OnboardingTab } from "./onboarding-tab";
import { ProjectsTab } from "./projects-tab";
import { ResetJudgingDataTab } from "./reset-judging-data-tab";
import { SettingsSection } from "./settings-section";
import { VenueTab } from "./venue-tab";
import { WalletTab } from "./wallet-tab";

// Grouped by what an organizer is trying to change, not by the module that
// stores it: every event date and deadline sits in "dates".
const GROUPS = [
  {
    id: "general",
    label: "settingsGroupGeneral",
    categories: ["event", "dates", "venue", "notifications", "editions"],
  },
  {
    id: "participation",
    label: "settingsGroupParticipation",
    categories: ["onboarding", "projects", "certificates"],
  },
  { id: "access", label: "settingsGroupAccess", categories: ["invites", "wallet"] },
  { id: "danger", label: "dangerZone", categories: ["danger"] },
] as const;
type Category = (typeof GROUPS)[number]["categories"][number];
const CATEGORIES = GROUPS.flatMap((g) => g.categories) as Category[];

/** Links saved before sections were merged open the same content. */
const LEGACY_TABS: Record<string, { category: Category; view?: "form" | "presence" }> = {
  schedule: { category: "dates" },
  judging: { category: "notifications" },
  liveActivities: { category: "notifications" },
  projectForm: { category: "projects", view: "form" },
  presence: { category: "certificates", view: "presence" },
};

const CATEGORY_ICONS = {
  event: TagIcon,
  editions: StackIcon,
  dates: CalendarDotsIcon,
  projects: FolderSimpleIcon,
  venue: MapPinIcon,
  wallet: WalletIcon,
  certificates: SealCheckIcon,
  invites: EnvelopeSimpleIcon,
  notifications: BellIcon,
  onboarding: ListChecksIcon,
  danger: WarningIcon,
} as const;

type SectionProps = {
  onDirtyChange: (dirty: boolean) => void;
  view?: "form" | "presence";
};

// One renderer per category: the section body, wired to the shared dirty report.
const SECTIONS: Record<Category, (props: SectionProps) => ReactNode> = {
  event: ({ onDirtyChange }) => <EventTab view="general" onDirtyChange={onDirtyChange} />,
  editions: () => <EditionsTab />,
  dates: ({ onDirtyChange }) => <DatesTab onDirtyChange={onDirtyChange} />,
  projects: ({ onDirtyChange, view }) => (
    <ProjectsTab onDirtyChange={onDirtyChange} initialView={view === "form" ? "form" : undefined} />
  ),
  venue: ({ onDirtyChange }) => <VenueTab onDirtyChange={onDirtyChange} />,
  wallet: ({ onDirtyChange }) => <WalletTab onDirtyChange={onDirtyChange} />,
  certificates: ({ onDirtyChange, view }) => (
    <CertificatesTab
      onDirtyChange={onDirtyChange}
      initialView={view === "presence" ? "presence" : undefined}
    />
  ),
  invites: ({ onDirtyChange }) => <InvitesTab onDirtyChange={onDirtyChange} />,
  notifications: ({ onDirtyChange }) => <NotificationsTab onDirtyChange={onDirtyChange} />,
  onboarding: ({ onDirtyChange }) => <OnboardingTab onDirtyChange={onDirtyChange} />,
  danger: () => <ResetJudgingDataTab icon={WarningIcon} />,
};

export default function EventSettingsPage() {
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const canEvent = useCan(CAPABILITIES.EVENT_MANAGE);
  const canVenue = useCan(CAPABILITIES.VENUE_MANAGE);
  const canWallet = useCan(CAPABILITIES.WALLET_MANAGE);
  const canPresence = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const canInvites = useCan(CAPABILITIES.INVITES_MANAGE);
  const canJudging = useCan(CAPABILITIES.QUEUE_ADMIN);
  const canProjectForm = useCan(CAPABILITIES.PROJECTS_EDIT);
  const canDanger = useCan(CAPABILITIES.ADMIN_ALL);
  const canReadEventConfig = canEvent || canVenue || canWallet || canPresence || canInvites;
  const canByCategory: Record<Category, boolean> = {
    event: canEvent,
    editions: canEvent,
    dates: canEvent || canPresence || canJudging,
    projects: canEvent || canProjectForm,
    venue: canVenue,
    wallet: canWallet,
    certificates: canPresence,
    invites: canInvites,
    notifications: canEvent || canJudging,
    onboarding: canEvent,
    danger: canDanger,
  };
  const visibleCategories = CATEGORIES.filter((c) => canByCategory[c]);
  const visibleGroups = GROUPS.map((g) => ({
    ...g,
    categories: g.categories.filter((c): c is Category => canByCategory[c]),
  })).filter((g) => g.categories.length > 0);
  const labels: Record<Category, string> = {
    event: t("eventTitle"),
    editions: t("editions"),
    dates: t("datesSettingsTitle"),
    projects: t("projectParticipationTitle"),
    venue: t("venueSectionTitle"),
    wallet: t("walletPassSectionTitle"),
    certificates: t("attendanceSettingsTitle"),
    invites: t("invitesSectionTitle"),
    notifications: t("notificationsAutomationTitle"),
    onboarding: t("onboardingSettingsTitle"),
    danger: t("dangerZone"),
  };

  // The URL is the only source of truth: no local mirror, so there is nothing
  // to write back and nothing to loop on (R003). A `?tab=` the caller cannot
  // manage shows the list; a lone visible section opens directly when no tab
  // is requested, since there is no list to return to.
  const tab = searchParams.get("tab");
  const legacy = tab ? LEGACY_TABS[tab] : undefined;
  const requested = legacy?.category ?? tab;
  const active: Category | null = requested
    ? (visibleCategories.find((c) => c === requested) ?? null)
    : visibleCategories.length === 1
      ? visibleCategories[0]
      : null;

  // Dirtiness belongs to the open section only (keyed by `active`), so it is
  // dropped in the same render the section unmounts and a back/sidebar exit can
  // never leave a stale flag behind (R011). Re-keying on `active` resets it
  // during render, before the next form mounts.
  const [dirtyState, setDirtyState] = useState<{ category: Category | null; dirty: boolean }>({
    category: null,
    dirty: false,
  });
  const [trackedActive, setTrackedActive] = useState(active);
  if (trackedActive !== active) {
    setTrackedActive(active);
    setDirtyState({ category: null, dirty: false });
  }
  const onDirtyChange = useCallback(
    (dirty: boolean) =>
      setDirtyState((prev) =>
        prev.category === active && prev.dirty === dirty ? prev : { category: active, dirty },
      ),
    [active],
  );
  const activeDirty = active !== null && dirtyState.category === active && dirtyState.dirty;

  // Links, browser Back and unload out of a dirty section are confirmed here.
  useUnsavedChangesGuard(activeDirty, { guardBrowserBack: true });

  if (visibleCategories.length === 0) {
    return <AccessDenied ask={t("noEventSettingsAccessDesc")} />;
  }

  const showBack = active !== null && visibleCategories.length > 1;

  return (
    <EventConfigProvider enabled={canReadEventConfig}>
      <PageLayout width="content">
        <PageHeader
          title={active ? labels[active] : t("eventSettings")}
          context={
            showBack ? (
              <Link
                href="/settings/event"
                className="inline-flex items-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
              >
                <ArrowLeftIcon aria-hidden="true" className="size-4" />
                {t("backToEventSettings")}
              </Link>
            ) : undefined
          }
        />

        {active === null ? (
          <div className="max-w-4xl space-y-6">
            {visibleGroups.map((group) => (
              <SettingsSection key={group.id} title={t(group.label)}>
                <RowGroup>
                  {group.categories.map((category) => (
                    <Row key={category} icon={CATEGORY_ICONS[category]}>
                      <Link
                        href={`/settings/event?tab=${category}`}
                        className="flex min-h-13 min-w-0 flex-1 items-center gap-3 rounded-control font-medium text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
                      >
                        <span className="min-w-0 flex-1 truncate">{labels[category]}</span>
                        <CaretRightIcon
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                      </Link>
                    </Row>
                  ))}
                </RowGroup>
              </SettingsSection>
            ))}
          </div>
        ) : (
          SECTIONS[active]({ onDirtyChange, view: legacy?.view })
        )}
      </PageLayout>
    </EventConfigProvider>
  );
}
