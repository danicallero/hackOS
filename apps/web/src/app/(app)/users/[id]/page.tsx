"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { useParams } from "next/navigation";
import { type ReactNode, useCallback } from "react";
import { CertificatesPanel } from "@/components/certificates/certificates-panel";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { MoreMenu } from "@/components/common/more-menu";
import { PageHeader } from "@/components/common/page-header";
import { PageSection } from "@/components/common/page-section";
import { PageState } from "@/components/common/page-state";
import {
  DialogProperty,
  MultiSelectProperty,
  Property,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "@/components/common/property-list";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { useFoodIntolerances } from "@/hooks/use-food-intolerances";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useLoadErrorToast } from "@/hooks/use-load-error-toast";
import { useServerResource } from "@/hooks/use-server-resource";
import { useShirtSizes } from "@/hooks/use-shirt-sizes";
import { api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { apiAssetUrl } from "@/lib/directory";
import { LANGS, languageName, pickText, type Translate, useLocale } from "@/lib/i18n";
import { personName } from "@/lib/logistics";
import { useCan, useSessionContext } from "@/lib/session";
import type { UserCard, UserDetail } from "@/lib/types";
import { useUrlTab } from "@/lib/url-tab";
import { ApplicationTab } from "./application-tab";
import { useBadgeActions, usePersonAccreditation } from "./badge-actions";
import { CertificateEvidence, useCertificateEvidence } from "./certificate-evidence";
import { useChangeEmail } from "./change-email";
import { LogsTab } from "./logs-tab";
import { PermissionsTab } from "./permissions-tab";
import { PhysicalActivity } from "./physical-activity";
import { PresenceSection } from "./presence-tab";
import { ProfileHeader } from "./profile-header";
import { ProjectsTab } from "./projects-tab";
import { PublicProfileTab } from "./public-profile-tab";
import { QrTab } from "./qr-tab";
import { RsvpSection } from "./rsvp-section";

const USER_TABS = [
  "attendance",
  "certificates",
  "application",
  "projects",
  "public-profile",
  "access",
  "activity",
] as const;

const DESK_TABS = ["attendance", "certificates"] as const;

/** H7-H10, H22-H24 */
export default function UserProfilePage() {
  const { t } = useLocale();
  const userId = Number(useParams<{ id: string }>().id);
  const canRead = useCan(CAPABILITIES.USERS_READ);
  const canScanActivity = useCan(CAPABILITIES.ACTIVITY_SCAN);
  const canCertificates = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const accreditation = usePersonAccreditation(userId);
  if (canRead) return <FullRecord userId={userId} accreditation={accreditation} />;
  if (
    accreditation.canAccredit ||
    canScanActivity ||
    accreditation.canReadPresence ||
    canCertificates
  )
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

/** `Property` reads `undefined` as loading, so a failed read has to say so itself. */
function valueReader<T>({ data, error }: { data?: T | null; error?: unknown }, t: Translate) {
  return (read: (data: T) => ReactNode): ReactNode => {
    if (data) return read(data) ?? null;
    return error ? <span className="text-muted-foreground">{t("notAvailable")}</span> : undefined;
  };
}

function badgeValue(badgeId: string | null | undefined) {
  return badgeId ? <span className="font-mono">{badgeId}</span> : null;
}

/** H22 */
function accreditationProperties(lookup: Accreditation["card"], t: Translate) {
  const value = valueReader(lookup, t);
  return [
    <Property key="access" label={t("eventAccessProperty")}>
      {value((card) =>
        card.hasEventAccess ? (
          t("booleanYes")
        ) : (
          <StatusBadge tone="danger">{t("noEventAccessStatus")}</StatusBadge>
        ),
      )}
    </Property>,
    <Property key="badge" label={t("badge")}>
      {value((card) => badgeValue(card.currentBadge))}
    </Property>,
  ];
}

/** H48 */
function personBackdrop(userId: number, image: string | null | undefined) {
  const photo = image ? apiAssetUrl(image) : null;
  return {
    color: mascotAvatarChoice(userId).background,
    ambient: photo ? { urls: [photo], active: photo } : undefined,
  };
}

function AttendanceView({ userId, user }: { userId: number; user?: UserDetail }) {
  const { t } = useLocale();
  const { canAny } = useSessionContext();
  const canCertificates = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const canReadPresence = canAny(CAPABILITIES.PRESENCE_SCAN, CAPABILITIES.LOGISTICS_STATS);
  return (
    <>
      {user && <QrTab user={user} />}
      {user && <RsvpSection userId={userId} />}
      {/* Whoever can only issue certificates reads the presence beside them. */}
      {(canReadPresence || !canCertificates) && <PresenceSection userId={userId} />}
      {user && (
        <PageSection prominent title={t("activityPasses")}>
          <PhysicalActivity userId={userId} embedded />
        </PageSection>
      )}
    </>
  );
}

/** #1083: the certificates view links here. */
function CertificatesView({ userId, named = false }: { userId: number; named?: boolean }) {
  return (
    <>
      <CertificatesPanel staffUserId={userId} namedBy={named ? "view" : undefined} />
      <CertificateEvidence userId={userId} />
    </>
  );
}

function FullRecord({ userId, accreditation }: { userId: number; accreditation: Accreditation }) {
  const { t, language } = useLocale();
  const canWrite = useCan(CAPABILITIES.USERS_WRITE);
  const canCertificates = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const { tab, navItem } = useUrlTab({
    values: canCertificates ? USER_TABS : USER_TABS.filter((value) => value !== "certificates"),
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
    staleError,
    refetch,
  } = useLiveQuery(
    (signal) => api.get<UserDetail>(`/api/users/${userId}`, { signal }),
    domainScope(SSE_TOPICS.IDENTITY),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["users", "detail", userId], enabled: validId },
  );
  const { intolerances, error: dictionaryError, reload: reloadDictionary } = useFoodIntolerances();
  const { sizes: shirtSizes } = useShirtSizes();
  useLoadErrorToast(dictionaryError, reloadDictionary, {
    failed: "couldNotLoadDictionary",
    loaded: "dictionaryLoaded",
  });
  const load = useCallback(async () => refetch(), [refetch]);
  const card = accreditation.card.data ?? null;
  const badge = useBadgeActions(card, accreditation.reload);
  const changeEmail = useChangeEmail(user, load);

  if (validId && loading && !error) return <SkeletonRecord />;

  if (!validId || !user || (error && isNotFoundError(error))) {
    const failed = Boolean(validId && error && !isNotFoundError(error));
    return (
      <PageState
        art={failed ? "unplugged" : "lost"}
        title={failed ? t("couldNotLoadUserProfile") : t("userNotFoundTitle")}
        description={error ? apiErrorText(error, t, t("profileNotLoaded")) : t("profileNotLoaded")}
        error={error}
        onRetry={failed ? () => refetch() : undefined}
      />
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
          {stale && <StaleDataNotice error={staleError} onRetry={() => refetch()} />}
          <ProfileHeader
            user={user}
            onPhotoChanged={load}
            state={<PresenceState inside={accreditation.inside} />}
            facts={
              <KeyFacts>
                <span key="email" className="flex items-center gap-(--space-related)">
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
            primaryAction={
              badge.primary ??
              (accreditation.canAccredit && !card && !accreditation.card.error ? (
                <Button disabled>
                  <IdentificationBadgeIcon aria-hidden="true" />
                  {t("assignBadgeAction")}
                </Button>
              ) : null)
            }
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
          items={[
            navItem("attendance", t("attendanceTab")),
            ...(canCertificates ? [navItem("certificates", t("certificates"))] : []),
            navItem("application", t("tabApplication")),
            navItem("projects", t("projects")),
            navItem("public-profile", t("publicProfileTitle")),
            navItem("access", t("accessTab")),
            navItem("activity", t("tabLogs")),
          ]}
        />
      }
      aside={
        <PropertyList title={t("profileDetails")}>
          <TextProperty
            label={t("firstName")}
            value={user.name}
            maxLength={200}
            disabled={!canWrite}
            required
            onSave={(name) => patch({ name })}
          />
          <TextProperty
            label={t("lastName")}
            value={user.surname}
            maxLength={200}
            disabled={!canWrite}
            required
            onSave={(surname) => patch({ surname })}
          />
          <DialogProperty
            label={t("email")}
            value={user.email}
            disabled={!changeEmail.open}
            onOpen={() => changeEmail.open?.()}
          />
          <TextProperty
            label={t("dniLabel")}
            value={user.dni}
            maxLength={50}
            disabled={!canWrite}
            onSave={(dni) => patch({ dni })}
          />
          <div className="col-span-full border-t my-2" />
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
            onSave={(language) => patch({ language: language ?? user.language })}
          />
          <div className="col-span-full border-t my-2" />
          {accreditation.canAccredit && [
            ...accreditationProperties(accreditation.card, t),
            <div key="divider" className="col-span-full border-t my-2" />,
          ]}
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
            multiline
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
        </PropertyList>
      }
    >
      {tab === "public-profile" && <PublicProfileTab key={user.id} user={user} onUpdated={load} />}
      {tab === "access" && <PermissionsTab user={user} onChanged={load} />}
      {tab === "attendance" && <AttendanceView userId={user.id} user={user} />}
      {tab === "certificates" && <CertificatesView userId={user.id} named />}
      {tab === "activity" && <LogsTab userId={user.id} />}
      {tab === "application" && <ApplicationTab userId={user.id} />}
      {tab === "projects" && <ProjectsTab userId={user.id} />}
    </RecordLayout>
  );
}

/** H8, H22-H25 */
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
  const canCertificates = useCan(CAPABILITIES.PRESENCE_MANAGE);
  const { tab, navItem } = useUrlTab({
    values: DESK_TABS,
    defaultValue: "attendance",
  });
  const bothViews = accreditation.canReadPresence && canCertificates;
  const showsCertificates = canCertificates && (!bothViews || tab === "certificates");
  const readsAttendance = accreditation.canReadPresence || canCertificates;
  const evidence = useCertificateEvidence(
    userId,
    canCertificates && !accreditation.canReadPresence,
  );
  const desk = useServerResource(
    ["users", "card", userId],
    (signal) => api.get<UserCard>(`/api/users/${userId}/card`, { signal }),
    { enabled: readsCard && Number.isFinite(userId) },
  );
  const badge = useBadgeActions(lookup.data ?? null, () => {
    accreditation.reload();
    void desk.reload();
  });
  const deskError = desk.error && !isNotFoundError(desk.error) ? desk.error : null;
  useLoadErrorToast(deskError, desk.reload, {
    failed: "couldNotLoadUserProfile",
    loaded: "userProfileLoaded",
  });
  const person = desk.data ?? lookup.data ?? timeline.data?.person ?? evidence.data?.person;
  const name = person
    ? personName({ ...person, userId }, t)
    : t("userNumberFallback", { id: userId });

  if (desk.error && isNotFoundError(desk.error))
    return (
      <PageState
        art="lost"
        title={t("userNotFoundTitle")}
        description={t("profileNotLoaded")}
        back={{ href: "/users", label: t("users") }}
      />
    );

  const badgeId = lookup.data ? lookup.data.currentBadge : desk.data?.badgeId;
  const lookupValue = valueReader(lookup, t);
  const deskValue = valueReader(desk, t);
  const properties =
    accreditation.canAccredit || readsCard ? (
      <PropertyList title={t("profileDetails")}>
        {accreditation.canAccredit
          ? accreditationProperties(lookup, t)
          : [
              <Property key="badge" label={t("badge")}>
                {deskValue((card) => badgeValue(card.badgeId))}
              </Property>,
            ]}
        {accreditation.canAccredit && [
          <Property key="dni" label={t("dniLabel")}>
            {lookupValue((card) => card.dni)}
          </Property>,
          <Property key="shirt" label={t("shirtSize")}>
            {lookupValue((card) => card.shirtSize)}
          </Property>,
          <Property key="food" label={t("foodLabel")}>
            {lookupValue((card) =>
              card.intolerances
                .map((item) =>
                  typeof item.label === "string"
                    ? item.label
                    : String(
                        (item.label as Record<string, string> | null)?.es ??
                          t("intoleranceFallback"),
                      ),
                )
                .join(", "),
            )}
          </Property>,
          <Property key="notes" label={t("notesLabel")}>
            {lookupValue((card) => card.foodIntoleranceNotes || card.notes)}
          </Property>,
        ]}
      </PropertyList>
    ) : null;
  return (
    <RecordLayout
      backdrop={personBackdrop(userId, desk.data?.image)}
      header={
        <PageHeader
          context={<BackLink href="/users" label={t("users")} />}
          leading={
            <UserAvatar
              name={name}
              userId={userId}
              image={desk.data?.image ?? null}
              className="size-header-mark"
              decorative
              enlarge="control"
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
          secondaryActions={badge.menuItems ? <MoreMenu>{badge.menuItems}</MoreMenu> : undefined}
        />
      }
      views={
        bothViews ? (
          <UnderlineNav
            label={t("profileSections")}
            items={[
              navItem("attendance", t("attendanceTab")),
              navItem("certificates", t("certificates")),
            ]}
          />
        ) : undefined
      }
      aside={readsAttendance ? properties : undefined}
    >
      {showsCertificates && <CertificatesView userId={userId} named={bothViews} />}
      {accreditation.canReadPresence && !showsCertificates && <AttendanceView userId={userId} />}
      {!readsAttendance && properties}
      {badge.dialogs}
    </RecordLayout>
  );
}
