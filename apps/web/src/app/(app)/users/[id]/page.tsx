"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { useParams } from "next/navigation";
import { useCallback } from "react";
import { CertificatesPanel } from "@/components/certificates/certificates-panel";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useServerResource } from "@/hooks/use-server-resource";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { api, isNotFoundError } from "@/lib/api";
import { apiErrorText, canRetry } from "@/lib/api-error-text";
import { apiAssetUrl } from "@/lib/directory";
import { LANGS, languageName, pickText, type Translate, useLocale } from "@/lib/i18n";
import { type AccreditationLookup, personName } from "@/lib/logistics";
import { useCan } from "@/lib/session";
import type { UserCard, UserDetail } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { ApplicationTab } from "./application-tab";
import { useBadgeActions, usePersonAccreditation } from "./badge-actions";
import { useChangeEmail } from "./change-email";
import { LogsTab } from "./logs-tab";
import { MealPlanSection } from "./meal-plan-section";
import { PermissionsTab } from "./permissions-tab";
import { PhysicalActivity } from "./physical-activity";
import { PresenceSection } from "./presence-tab";
import { ProfileHeader } from "./profile-header";
import { ProjectsTab } from "./projects-tab";
import { PublicProfileTab } from "./public-profile-tab";
import { QrTab } from "./qr-tab";

const USER_TABS = [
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
  const canScanActivity = useCan(CAPABILITIES.ACTIVITY_SCAN);
  const accreditation = usePersonAccreditation(userId);
  if (canRead) return <FullRecord userId={userId} accreditation={accreditation} />;
  if (accreditation.canAccredit || canScanActivity || accreditation.canReadPresence)
    return (
      <DeskRecord
        userId={userId}
        accreditation={accreditation}
        readsCard={accreditation.canAccredit || canScanActivity}
      />
    );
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

/** The person's photo behind their record, else their mascot's color (H48). */
function personBackdrop(userId: number, image: string | null | undefined) {
  const photo = image ? apiAssetUrl(image) : null;
  return {
    color: mascotAvatarChoice(userId).background,
    ambient: photo ? { urls: [photo], active: photo } : undefined,
  };
}

function AttendanceView({ userId, user }: { userId: number; user?: UserDetail }) {
  const { t } = useLocale();
  const canCertificates = useCan(CAPABILITIES.PRESENCE_MANAGE);
  return (
    <>
      {user && <QrTab user={user} />}
      {user?.isSponsorRep && <MealPlanSection userId={userId} />}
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
    defaultValue: "attendance",
    aliases: {
      overview: "attendance",
      qr: "attendance",
      permissions: "access",
      presence: "attendance",
    },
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
          art="warning"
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
      backdrop={personBackdrop(userId, user.image)}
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
                {user.visibleRoleName && <span key="role">{user.visibleRoleName}</span>}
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
            label={t("staffNotesLabel")}
            value={user.notes}
            maxLength={4000}
            multiline
            disabled={!canWrite}
            onSave={(notes) => patch({ notes })}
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
      {tab === "public-profile" && <PublicProfileTab key={user.id} user={user} onUpdated={load} />}
      {tab === "access" && <PermissionsTab user={user} onChanged={load} />}
      {tab === "attendance" && <AttendanceView userId={user.id} user={user} />}
      {tab === "activity" && <LogsTab userId={user.id} />}
      {tab === "application" && <ApplicationTab userId={user.id} />}
      {tab === "projects" && <ProjectsTab userId={user.id} />}
    </RecordLayout>
  );
}

/**
 * H8, H22-H25: the record as a desk reads it. Scanning volunteers get the
 * desk card (name, photo, badge, role); the accreditation desk adds what it
 * checks before handing over a badge and the badge actions.
 */
function DeskRecord({
  userId,
  accreditation,
  readsCard,
}: {
  userId: number;
  accreditation: Accreditation;
  readsCard: boolean;
}) {
  const { t } = useLocale();
  const { card: lookup, timeline } = accreditation;
  const desk = useServerResource(
    ["users", "card", userId],
    (signal) => api.get<UserCard>(`/api/users/${userId}/card`, { signal }),
    { enabled: readsCard && Number.isFinite(userId) },
  );
  const badge = useBadgeActions(lookup.data ?? null, () => {
    accreditation.reload();
    void desk.reload();
  });
  const person = desk.data ?? lookup.data ?? timeline.data?.person;
  const name = person ? personName({ ...person, userId }) : t("userNumberFallback", { id: userId });

  if (desk.error && isNotFoundError(desk.error))
    return (
      <PageState
        title={t("userNotFoundTitle")}
        description={t("profileNotLoaded")}
        back={{ href: "/users", label: t("peopleTab") }}
      />
    );

  const badgeId = lookup.data ? lookup.data.currentBadge : desk.data?.badgeId;
  const properties =
    lookup.data || desk.data ? (
      <PropertyList title={t("profileDetails")}>
        {lookup.data
          ? accreditationProperties(lookup.data, t)
          : desk.data && [
              <Property key="badge" label={t("badge")}>
                {desk.data.badgeId && <span className="font-mono">{desk.data.badgeId}</span>}
              </Property>,
              <Property key="confirmed" label={t("confirmedSpotProperty")}>
                {desk.data.confirmedSpot ? (
                  t("booleanYes")
                ) : (
                  <StatusBadge tone="warning">{t("notConfirmed")}</StatusBadge>
                )}
              </Property>,
            ]}
        {lookup.data && (
          <>
            <Property label={t("dniLabel")}>{lookup.data.dni}</Property>
            <Property label={t("shirtSize")}>{lookup.data.shirtSize}</Property>
            <Property label={t("foodLabel")}>
              {lookup.data.intolerances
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
              {lookup.data.foodIntoleranceNotes || lookup.data.notes}
            </Property>
          </>
        )}
      </PropertyList>
    ) : null;
  return (
    <RecordLayout
      backdrop={personBackdrop(userId, desk.data?.image)}
      header={
        <PageHeader
          context={<BackLink href="/users" label={t("peopleTab")} />}
          leading={
            <UserAvatar
              name={name}
              userId={userId}
              image={desk.data?.image ?? null}
              className="size-10"
              decorative
            />
          }
          title={name}
          state={<PresenceState inside={accreditation.inside} />}
          meta={
            <KeyFacts>
              {desk.data?.visibleRoleName && <span key="role">{desk.data.visibleRoleName}</span>}
              {badgeId && (
                <span key="badge" className="font-mono">
                  {badgeId}
                </span>
              )}
            </KeyFacts>
          }
          primaryAction={badge.primary}
          secondaryActions={
            badge.menuItems ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton label={t("moreActions")} variant="outline">
                    <DotsThreeIcon aria-hidden="true" />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">{badge.menuItems}</DropdownMenuContent>
              </DropdownMenu>
            ) : undefined
          }
        />
      }
      // Without presence there is nothing else to read, so the properties take the main column.
      aside={accreditation.canReadPresence ? properties : undefined}
    >
      {desk.error ? (
        <ContextualError
          message={apiErrorText(desk.error, t, t("couldNotLoadUserProfile"))}
          onRetry={canRetry(desk.error) ? desk.reload : undefined}
        />
      ) : null}
      {lookup.error ? (
        <ContextualError
          message={errorMessage(lookup.error, t, t("userLookupFailed"))}
          onRetry={lookup.reload}
        />
      ) : null}
      {accreditation.canReadPresence ? <AttendanceView userId={userId} /> : properties}
      {badge.dialogs}
    </RecordLayout>
  );
}
