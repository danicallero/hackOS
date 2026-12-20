"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useParams } from "next/navigation";
import { useCallback } from "react";
import { CertificatesPanel } from "@/components/certificates/certificates-panel";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import {
  MultiSelectProperty,
  Property,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "@/components/common/property-list";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { Spinner } from "@/components/common/spinner";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorMessage } from "@/components/logistics/ui";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { LANGS, languageName, pickText, type Translate, useLocale } from "@/lib/i18n";
import { type AccreditationLookup, personName } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import type { UserDetail } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { ApplicationTab } from "./application-tab";
import { useBadgeActions, usePersonAccreditation } from "./badge-actions";
import { useChangeEmail } from "./change-email";
import { LogsTab } from "./logs-tab";
import { OverviewTab } from "./overview-tab";
import { PermissionsTab } from "./permissions-tab";
import { PhysicalActivity } from "./physical-activity";
import { PresenceSection } from "./presence-tab";
import { ProfileHeader } from "./profile-header";
import { ProjectsTab } from "./projects-tab";
import { PublicProfileTab } from "./public-profile-tab";
import { QrTab } from "./qr-tab";
import { roleDisplayName } from "./shared";

const USER_TABS = [
  "overview",
  "attendance",
  "application",
  "projects",
  "public-profile",
  "access",
  "activity",
] as const;

/**
 * H7-H10, H22-H24: the one person record. People with only an accreditation
 * or presence capability get the same record reduced to what they may read.
 */
export default function UserProfilePage() {
  const { t } = useLocale();
  const userId = Number(useParams<{ id: string }>().id);
  const canRead = useCan(CAPABILITIES.USERS_READ);
  const accreditation = usePersonAccreditation(userId);
  if (canRead) return <FullRecord userId={userId} accreditation={accreditation} />;
  if (accreditation.canAccredit || accreditation.canReadPresence)
    return <AttendanceRecord userId={userId} accreditation={accreditation} />;
  return <AccessDenied ask={t("presenceDeniedDesc")} />;
}

type Accreditation = ReturnType<typeof usePersonAccreditation>;

function PresenceState({ inside }: { inside: boolean | null }) {
  const { t } = useLocale();
  if (inside === null) return null;
  return (
    <StatusBadge tone={inside ? "success" : "neutral"}>
      {inside ? t("presenceInside") : t("presenceOutside")}
    </StatusBadge>
  );
}

/** H22: what the desk checks before handing over a badge, as separate panel rows. */
function accreditationProperties(card: AccreditationLookup, t: Translate) {
  return [
    <Property key="badge" label={t("badge")}>
      {card.currentBadge && <span className="font-mono">{card.currentBadge}</span>}
    </Property>,
    <Property key="access" label={t("eventAccessProperty")}>
      {card.hasEventAccess ? (
        t("booleanYes")
      ) : (
        <StatusBadge tone="danger">{t("noEventAccessStatus")}</StatusBadge>
      )}
    </Property>,
    <Property key="confirmed" label={t("confirmedSpotProperty")}>
      {card.confirmed ? (
        t("booleanYes")
      ) : (
        <StatusBadge tone="warning">{t("notConfirmed")}</StatusBadge>
      )}
    </Property>,
  ];
}

function AttendanceView({ userId, user }: { userId: number; user?: UserDetail }) {
  const { t } = useLocale();
  const canCertificates = useCan(CAPABILITIES.PRESENCE_MANAGE);
  return (
    <>
      {user && <QrTab user={user} />}
      <PresenceSection userId={userId} />
      {user && (
        <PageSection prominent title={t("activityPasses")}>
          <PhysicalActivity userId={userId} embedded />
        </PageSection>
      )}
      {user && canCertificates ? <CertificatesPanel staffUserId={userId} /> : null}
    </>
  );
}

function FullRecord({ userId, accreditation }: { userId: number; accreditation: Accreditation }) {
  const { t, language } = useLocale();
  const canWrite = useCan(CAPABILITIES.USERS_WRITE);
  const { tab, hrefFor } = useUrlTab({
    values: USER_TABS,
    defaultValue: "overview",
    aliases: { qr: "attendance", permissions: "access", presence: "attendance" },
  });
  const validId = Number.isFinite(userId);
  const {
    data: user,
    error,
    loading,
    stale,
    refetch,
  } = useLiveQuery(
    (signal) => api.get<UserDetail>(`/api/users/${userId}`, { signal }),
    domainScope(SSE_TOPICS.IDENTITY),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["users", "detail", userId], enabled: validId },
  );
  const { intolerances, error: dictionaryError, reload: reloadDictionary } = useFoodIntolerances();
  const { sizes: shirtSizes } = useShirtSizes();
  const load = useCallback(async () => refetch(), [refetch]);
  const card = accreditation.card.data ?? null;
  const badge = useBadgeActions(card, accreditation.reload);
  const changeEmail = useChangeEmail(user, load);

  if (validId && loading && !error) return <Spinner className="size-5" />;

  if (!validId || !user || (error && isNotFoundError(error))) {
    if (validId && error && !isNotFoundError(error)) {
      return (
        <ContextualError
          message={apiErrorText(error, t, t("couldNotLoadUserProfile"))}
          onRetry={() => refetch()}
        />
      );
    }
    return (
      <PageLayout>
        <BackLink href="/users" label={t("users")} />
        <EmptyState
          title={t("userNotFoundTitle")}
          description={
            error ? apiErrorText(error, t, t("profileNotLoaded")) : t("profileNotLoaded")
          }
        />
      </PageLayout>
    );
  }

  const patch = async (body: Partial<UserDetail>) => {
    await api.patch<UserDetail>(`/api/users/${user.id}`, body);
    await load();
  };

  return (
    <RecordLayout
      header={
        <>
          {stale && <StaleDataNotice onRetry={() => refetch()} />}
          {dictionaryError ? (
            <ContextualError message={t("couldNotLoadDictionary")} onRetry={reloadDictionary} />
          ) : null}
          <ProfileHeader
            user={user}
            onPhotoChanged={load}
            state={<PresenceState inside={accreditation.inside} />}
            facts={
              <KeyFacts>
                <span key="email" className="flex items-center gap-1.5">
                  {user.email}
                  {!user.emailVerified && (
                    <StatusBadge tone="warning">{t("unverified")}</StatusBadge>
                  )}
                </span>
                <span key="role">{roleDisplayName(user.visibleRoleName, t)}</span>
                {user.badgeId && (
                  <span key="badge" className="font-mono">
                    {user.badgeId}
                  </span>
                )}
              </KeyFacts>
            }
            primaryAction={badge.primary}
            menuItems={
              <>
                {changeEmail.menuItem}
                {badge.menuItems}
              </>
            }
            dialogs={
              <>
                {badge.dialogs}
                {changeEmail.dialog}
              </>
            }
          />
        </>
      }
      views={
        <UnderlineNav
          label={t("profileSections")}
          items={(
            [
              ["overview", t("tabOverview")],
              ["attendance", t("attendanceTab")],
              ["application", t("tabApplication")],
              ["projects", t("projects")],
              ["public-profile", t("publicProfileTitle")],
              ["access", t("accessTab")],
              ["activity", t("tabLogs")],
            ] as const
          ).map(([value, label]) => ({ href: hrefFor(value), label, current: tab === value }))}
        />
      }
      aside={
        <PropertyList title={t("profileDetails")}>
          {card && accreditationProperties(card, t)}
          <SelectProperty
            label={t("shirtSize")}
            value={user.shirtSize}
            options={shirtSizes.map((size) => ({ value: size, label: size }))}
            disabled={!canWrite}
            onSave={(shirtSize) => patch({ shirtSize })}
          />
          <SelectProperty
            label={t("language")}
            value={user.language}
            options={LANGS.map((language) => ({ value: language, label: languageName(language) }))}
            disabled={!canWrite}
            onSave={(language) => (language ? patch({ language }) : Promise.resolve())}
          />
          <MultiSelectProperty
            label={t("intolerancesProperty")}
            value={user.foodIntolerances.map(String)}
            options={intolerances.map((item) => ({
              value: String(item.id),
              label: pickText(item.label, language),
            }))}
            disabled={!canWrite}
            onSave={(ids) => patch({ foodIntolerances: ids.map(Number) })}
          />
          <TextProperty
            label={t("dietaryNotesLabel")}
            value={user.foodIntoleranceNotes}
            maxLength={2000}
            disabled={!canWrite}
            onSave={(foodIntoleranceNotes) => patch({ foodIntoleranceNotes })}
          />
          <TextProperty
            label={t("dniLabel")}
            value={user.dni}
            maxLength={50}
            disabled={!canWrite}
            onSave={(dni) => patch({ dni })}
          />
          <TextProperty
            label={t("firstName")}
            value={user.name}
            maxLength={200}
            disabled={!canWrite}
            onSave={(name) => (name ? patch({ name }) : Promise.resolve())}
          />
          <TextProperty
            label={t("lastName")}
            value={user.surname}
            maxLength={200}
            disabled={!canWrite}
            onSave={(surname) => (surname ? patch({ surname }) : Promise.resolve())}
          />
        </PropertyList>
      }
    >
      {tab === "overview" && <OverviewTab user={user} onUpdated={load} />}
      {tab === "public-profile" && <PublicProfileTab key={user.id} user={user} onUpdated={load} />}
      {tab === "access" && <PermissionsTab user={user} onChanged={load} />}
      {tab === "attendance" && <AttendanceView userId={user.id} user={user} />}
      {tab === "activity" && <LogsTab userId={user.id} />}
      {tab === "application" && <ApplicationTab userId={user.id} />}
      {tab === "projects" && <ProjectsTab userId={user.id} />}
    </RecordLayout>
  );
}

/** H22-H24: the record as the accreditation desk and door staff may read it. */
function AttendanceRecord({
  userId,
  accreditation,
}: {
  userId: number;
  accreditation: Accreditation;
}) {
  const { t } = useLocale();
  const { card, timeline } = accreditation;
  const badge = useBadgeActions(card.data ?? null, accreditation.reload);
  const person = card.data ?? timeline.data?.person;
  const name = person ? personName({ ...person, userId }) : t("userNumberFallback", { id: userId });
  return (
    <RecordLayout
      header={
        <PageHeader
          context={<BackLink href="/logistics/presence?tab=people" label={t("peopleTab")} />}
          leading={<UserAvatar name={name} userId={userId} image={null} decorative />}
          title={name}
          state={<PresenceState inside={accreditation.inside} />}
          meta={
            card.data?.email ? (
              <KeyFacts>
                <span key="email">{card.data.email}</span>
              </KeyFacts>
            ) : undefined
          }
          primaryAction={badge.primary}
        />
      }
      aside={
        card.data ? (
          <PropertyList title={t("profileDetails")}>
            {accreditationProperties(card.data, t)}
            <Property label={t("dniLabel")}>{card.data.dni}</Property>
            <Property label={t("shirtSize")}>{card.data.shirtSize}</Property>
            <Property label={t("foodLabel")}>
              {card.data.intolerances
                .map((item) =>
                  typeof item.label === "string"
                    ? item.label
                    : String(
                        (item.label as Record<string, string> | null)?.es ??
                          t("intoleranceFallback"),
                      ),
                )
                .join(", ")}
            </Property>
            <Property label={t("notesLabel")}>
              {card.data.foodIntoleranceNotes || card.data.notes}
            </Property>
          </PropertyList>
        ) : undefined
      }
    >
      {card.error ? (
        <ContextualError
          message={errorMessage(card.error, t, t("userLookupFailed"))}
          onRetry={card.reload}
        />
      ) : null}
      {accreditation.canReadPresence && <AttendanceView userId={userId} />}
      {badge.dialogs}
    </RecordLayout>
  );
}
