"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { EyeSlashIcon } from "@phosphor-icons/react/dist/csr/EyeSlash";
import { FilePdfIcon } from "@phosphor-icons/react/dist/csr/FilePdf";
import { IdentificationBadgeIcon } from "@phosphor-icons/react/dist/csr/IdentificationBadge";
import { MonitorIcon } from "@phosphor-icons/react/dist/csr/Monitor";
import { ScanIcon } from "@phosphor-icons/react/dist/csr/Scan";
import { ToggleRightIcon } from "@phosphor-icons/react/dist/csr/ToggleRight";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useEffect, useId, useRef, useState } from "react";
import { ChoiceCard, ChoiceGroup } from "@/components/common/choice-card";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { PlainButton } from "@/components/common/plain-button";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { JourneyDock } from "@/components/onboarding/journey/journey-dock";
import { JourneyPoints, usePartHeading } from "@/components/onboarding/journey/journey-stage";
import { CvViewer } from "@/components/profile/cv-viewer";
import { ProfilePhoto } from "@/components/profile/profile-photo";
import {
  blankLink,
  type GithubAccountStatus,
  OWN_CV_PATH,
  ProfileTextFields,
  ProfileVisibilityFields,
  type PublicProfile,
  type Settings,
  ShareToggleCard,
  SwitchRow,
  savedLinks,
  settingsFrom,
} from "@/components/profile/public-profile-form";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { ApiError, api, apiUpload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { openGithubLink } from "@/lib/github-link";
import { useLocale } from "@/lib/i18n";
import { attendsAsParticipant } from "@/lib/onboarding";
import { useSessionContext } from "@/lib/session";
import { showErrorToast, toast } from "@/lib/toast";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

export { DirectoryCard } from "@/components/profile/public-profile-form";
export type { DirectoryEntry } from "@/lib/directory";

/** A profile tagged with the save generation current when its request started. */
interface Snapshot {
  generation: number;
  profile: PublicProfile;
}

const CV_MAX_BYTES = 5 * 1024 * 1024;

/**
 * While the opt-in is off only the opt-in itself counts: hidden fields can
 * neither enable Save nor be published by it (#934). A published helper
 * profile shows the fields on the help desk (H61), so they stay editable.
 */
function sameSettings(a: Settings, b: Settings, helperPublished = false): boolean {
  if (!helperPublished && !a.directoryVisible && !b.directoryVisible) return true;
  return (Object.keys(a) as (keyof Settings)[]).every((key) => {
    if (key === "socials") {
      return JSON.stringify(savedLinks(a.socials)) === JSON.stringify(savedLinks(b.socials));
    }
    return typeof a[key] === "string"
      ? String(a[key]).trim() === String(b[key]).trim()
      : a[key] === b[key];
  });
}

/**
 * Mirrors the API's display name: given name plus the surname or its first
 * code point (`left(btrim(surname), 1)`), so astral letters stay whole.
 */
export function displayName(me: Pick<Me, "name" | "surname">, showSurname: boolean): string {
  const name = (me.name ?? "").trim();
  const surname = (me.surname ?? "").trim();
  if (!surname) return name;
  return `${name} ${showSurname ? surname : `${Array.from(surname)[0]}.`}`;
}

/**
 * Public profile opt-in and card (#934, #935), managed from My profile: what
 * the people who scan the owner's badge see.
 * Without event access the API answers 403 and the section stays hidden.
 *
 * Refreshes ride the personal stream the shell already holds (event access
 * changes), a change to the session's name or photo, and refocusing. The global `directory` topic would wake every open profile for any
 * attendee's write (docs/directory.md). The CV file saves on its own; the
 * switch that shares it is part of the form.
 */
export function PublicProfileCard({
  onboarding,
  onDirtyChange,
  onSaved,
}: {
  /** `onFinished` says which explicit choice was saved: create (opt in) or hidden (decline). */
  onboarding?: {
    onFinished: (choice: "create" | "hidden") => void;
    /** Reopened after publishing: straight to the fields, to change them. */
    published?: boolean;
    /** Filled with a draft save while there are edits: keeps them without opting in or answering the step. */
    saveDraft?: React.MutableRefObject<(() => Promise<boolean>) | null>;
  };
  /** Lets the profile's section list mark a section that holds unsaved edits. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Called after a successful save, so another mounted copy of the editor can reload. */
  onSaved?: () => void;
} = {}) {
  const { me } = useSessionContext();
  const participant = attendsAsParticipant(me);
  const { t } = useLocale();
  // Bumped by every successful save; a GET that started earlier is stale.
  const generation = useRef(0);
  // H61: the same fields are what help desk users see while the helper profile is published.
  const helperPublished = useOwnHelperProfile().data?.published === true;
  const { data, error, refetch } = useLiveQuery<Snapshot>(
    async () => {
      const startedAt = generation.current;
      return {
        generation: startedAt,
        profile: await api.get<PublicProfile>("/api/me/public-profile"),
      };
    },
    REALTIME_SCOPES.PERSONAL,
    [EVENTS.USER_SESSION_CHANGED],
    {
      queryKey: [me?.name, me?.surname, me?.image, helperPublished],
      resourceKey: ["me", "public-profile", me?.name, me?.surname, me?.image, helperPublished],
    },
  );
  const [saved, setSaved] = useState<Snapshot | null>(null);
  // Unsaved edits; null means the form shows the stored settings.
  const [edits, setEdits] = useState<Settings | null>(null);
  // Journey only: the first screen explains and asks; the fields open once the person wants a profile.
  const [phase, setPhase] = useState<"why" | "shows" | "about">(
    onboarding?.published ? "shows" : "why",
  );
  const editing = phase !== "why";
  const formId = useId();
  const partHeading = usePartHeading(phase);
  const [savingChoice, setSavingChoice] = useState<"create" | "hidden" | null>(null);
  const [answer, setAnswer] = useState<"create" | "hidden" | null>(null);
  const pending = savingChoice !== null;
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // One key per pending change set, so a retried save replays instead of re-applying.
  const idempotencyKey = useRef<{ key: string; directoryVisible: boolean } | null>(null);

  const latest = data && (!saved || data.generation >= saved.generation) ? data : saved;
  const profile = latest?.profile ?? null;
  const latestProfile = useRef(profile);
  latestProfile.current = profile;
  const stored = profile ? settingsFrom(profile) : null;
  const initialSettings =
    onboarding && stored
      ? {
          ...stored,
          directoryVisible: true,
          socials: stored.socials.length ? stored.socials : [blankLink()],
        }
      : stored;
  const settings = edits ?? initialSettings;
  const dirty = Boolean(
    initialSettings && settings && !sameSettings(settings, initialSettings, helperPublished),
  );
  const fieldsOpen = Boolean(settings?.directoryVisible || helperPublished);
  const githubStatus = useServerResource<GithubAccountStatus>(
    ["me-github"],
    (signal) => api.get<GithubAccountStatus>("/api/me/github", { signal }),
    { enabled: fieldsOpen },
  );
  // Linking GitHub leaves the page: edits wait in this tab's storage for the return.
  const [linking, setLinking] = useState(false);
  const draftKey = me ? `github-link:${onboarding ? "onboarding" : "profile"}:${me.id}` : null;
  useUnsavedChangesGuard(dirty && !linking);

  useEffect(() => {
    if (!draftKey) return;
    const draft = sessionStorage.getItem(draftKey);
    if (!draft) return;
    sessionStorage.removeItem(draftKey);
    setEdits((JSON.parse(draft) as { edits: Settings | null }).edits);
    setPhase("about");
  }, [draftKey]);

  // Back from GitHub can restore this page from the browser's cache, still "leaving".
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => event.persisted && setLinking(false);
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [onDirtyChange, dirty]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  if (!me) return null;
  if (!profile || !stored || !settings) {
    if (!error && onboarding)
      return (
        <SkeletonRegion>
          <SkeletonForm fields={5} />
        </SkeletonRegion>
      );
    if (!error || (error instanceof ApiError && error.status === 403)) return null;
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadPublicProfile"))}
        onRetry={() => refetch("retry")}
      />
    );
  }

  function update(patch: Partial<Settings>) {
    idempotencyKey.current = null;
    setSaveError(null);
    setEdits((current) => {
      const next = { ...(current ?? (initialSettings as Settings)), ...patch };
      // Back to the stored settings (hidden edits are discarded): follow refreshes again.
      const matchesStored = sameSettings(next, initialSettings as Settings, helperPublished);
      // #935: empty link rows are editor state even though they are not saved.
      const sameLinkRows =
        JSON.stringify(next.socials) === JSON.stringify(initialSettings?.socials);
      return matchesStored && (!fieldsOpen || sameLinkRows) ? null : next;
    });
  }

  /** A response from a CV write replaces the stored state; unsaved edits stay. */
  function commit(next: PublicProfile) {
    generation.current += 1;
    setSaved({ generation: generation.current, profile: next });
  }

  /** The upload already stored the switch; unsaved edits stay (#934). */
  function photoShown() {
    idempotencyKey.current = null;
    if (latestProfile.current) commit({ ...latestProfile.current, showPhoto: true });
    setEdits((current) => current && { ...current, showPhoto: true });
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    void submitChoice(settings?.directoryVisible);
  }

  async function submitChoice(directoryVisible: boolean | undefined) {
    if (!settings || !stored) return;
    // Turning the opt-in off keeps the stored public fields: nothing hidden is
    // published. A published helper still edits them for the help desk (H61).
    const body =
      directoryVisible || helperPublished
        ? { ...settings, directoryVisible: Boolean(directoryVisible) }
        : { ...stored, directoryVisible: false };
    setSavingChoice(directoryVisible ? "create" : "hidden");
    setSaveError(null);
    if (
      !idempotencyKey.current ||
      idempotencyKey.current.directoryVisible !== body.directoryVisible
    ) {
      idempotencyKey.current = {
        key: crypto.randomUUID(),
        directoryVisible: body.directoryVisible,
      };
    }
    try {
      const next = await api.put<PublicProfile>(
        "/api/me/public-profile",
        {
          ...(onboarding ? { completeOnboarding: true } : {}),
          directoryVisible: body.directoryVisible,
          showSurname: body.showSurname,
          showPhoto: body.showPhoto,
          showProject: body.showProject,
          showGithub: body.showGithub,
          headline: body.headline.trim() || null,
          locationNote: body.locationNote.trim() || null,
          bio: body.bio.trim() || null,
          socials: savedLinks(body.socials),
          shareCv: body.shareCv,
        },
        { headers: { "Idempotency-Key": idempotencyKey.current.key } },
      );
      idempotencyKey.current = null;
      commit(next);
      setEdits(null);
      onSaved?.();
      if (onboarding) onboarding.onFinished(directoryVisible ? "create" : "hidden");
      else toast.success(t("publicProfileSaved"), { compactTitle: t("toastSavePublicProfile") });
    } catch (err) {
      setSaveError(apiErrorText(err, t, t("couldNotSavePublicProfile")));
      showErrorToast(
        err instanceof ApiError ? err : new Error(t("couldNotSavePublicProfile")),
        t("toastSavePublicProfile"),
      );
    } finally {
      setSavingChoice(null);
    }
  }

  /** Journey only: store the edited fields as they are, hidden and unanswered. Consent stays the explicit Create. */
  async function saveDraft(): Promise<boolean> {
    if (!settings || !stored) return true;
    try {
      const next = await api.put<PublicProfile>(
        "/api/me/public-profile",
        {
          directoryVisible: stored.directoryVisible,
          showSurname: settings.showSurname,
          showPhoto: settings.showPhoto,
          showProject: settings.showProject,
          showGithub: settings.showGithub,
          headline: settings.headline.trim() || null,
          locationNote: settings.locationNote.trim() || null,
          bio: settings.bio.trim() || null,
          socials: savedLinks(settings.socials),
          shareCv: settings.shareCv,
        },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      );
      commit(next);
      setEdits(null);
      onSaved?.();
      return true;
    } catch (err) {
      showErrorToast(
        err instanceof ApiError ? err : new Error(t("couldNotSavePublicProfile")),
        t("toastSavePublicProfile"),
      );
      return false;
    }
  }
  if (onboarding?.saveDraft) onboarding.saveDraft.current = dirty ? saveDraft : null;

  async function linkGithub() {
    if (!draftKey) return;
    setLinking(true);
    sessionStorage.setItem(draftKey, JSON.stringify({ edits }));
    try {
      await openGithubLink(onboarding ? "onboarding" : "public-profile");
    } catch (err) {
      sessionStorage.removeItem(draftKey);
      setLinking(false);
      toast.error(apiErrorText(err, t, t("githubLinkFailed")), { compactTitle: "GitHub" });
    }
  }

  const _hasCv = profile.cv !== null;
  return (
    <form id={formId} className="@container min-w-0" onSubmit={onSubmit}>
      <div className="space-y-(--space-within-section)">
        {saveError && <ContextualError message={saveError} />}
        {/* Locked while saving, so no edit is lost when the response lands. */}
        <fieldset disabled={pending} className="min-w-0 space-y-(--space-within-section)">
          {!(onboarding && phase === "why") && (
            <div className="flex min-w-0 items-center gap-4">
              <ProfilePhoto publicProfile={{ onShown: photoShown, onBusyChange: setPhotoBusy }} />
              <div className="min-w-0">
                <p className="truncate font-medium">
                  {[me.name, me.surname].filter(Boolean).join(" ")}
                </p>
                <p className="text-muted-foreground truncate text-sm">{me.email}</p>
              </div>
            </div>
          )}
          {onboarding ? (
            !editing && (
              // The question leads the column, as on every question step; why follows the answers.
              <div className="space-y-(--page-section-gap)">
                <section aria-labelledby="networking-question" className="space-y-3">
                  <h2
                    ref={partHeading}
                    tabIndex={-1}
                    id="networking-question"
                    className="type-section-title"
                  >
                    {t("networkingOnboardingQuestion")}
                  </h2>
                  <ChoiceGroup labelledBy="networking-question" className="space-y-3">
                    <ChoiceCard
                      icon={IdentificationBadgeIcon}
                      title={t("networkingOnboardingSetUp")}
                      body={t("networkingOnboardingSetUpBody")}
                      checked={answer === "create"}
                      disabled={pending}
                      onSelect={() => setAnswer("create")}
                    />
                    <ChoiceCard
                      icon={EyeSlashIcon}
                      title={t("networkingOnboardingHidden")}
                      body={t("networkingOnboardingHiddenBody")}
                      checked={answer === "hidden"}
                      disabled={pending}
                      onSelect={() => setAnswer("hidden")}
                    />
                  </ChoiceGroup>
                  <JourneyDock
                    primary={{
                      label: t("onboardingContinue"),
                      disabled: !answer,
                      loading: savingChoice === "hidden",
                      onClick: () =>
                        answer === "hidden" ? void submitChoice(false) : setPhase("shows"),
                    }}
                  />
                </section>
                <JourneyPoints
                  points={[
                    {
                      id: "scan",
                      icon: ScanIcon,
                      title: t("publicProfileWhy1Title"),
                      body: t(participant ? "publicProfileWhy1Body" : "publicProfileWhy1BodyGuest"),
                    },
                    {
                      id: "choose",
                      icon: ToggleRightIcon,
                      title: t("publicProfileWhy2Title"),
                      body: t(participant ? "publicProfileWhy2Body" : "publicProfileWhy2BodyGuest"),
                    },
                    {
                      id: "screens",
                      icon: MonitorIcon,
                      title: t("publicProfileWhy3Title"),
                      body: t("publicProfileWhy3Body"),
                    },
                  ]}
                />
              </div>
            )
          ) : (
            <ShareToggleCard
              checked={settings.directoryVisible}
              onChange={(directoryVisible) => update({ directoryVisible })}
              label={t("publicProfileVisible")}
              hint={t("publicProfileAudience")}
            />
          )}
          {!(onboarding && !editing) && !settings.directoryVisible && helperPublished && (
            <p className="text-muted-foreground text-sm">{t("publicProfileHelpDeskOnly")}</p>
          )}
          {!fieldsOpen && (
            <p className="text-muted-foreground text-sm">{t("publicProfileFieldsOffHint")}</p>
          )}
          {/* What sharing would show stays in view while it is off, but cannot be edited. */}
          {!(onboarding && !editing) && (
            <fieldset
              disabled={!fieldsOpen}
              className={cn(
                "min-w-0 space-y-(--space-within-section) transition-opacity",
                !onboarding &&
                  "@4xl:grid @4xl:grid-cols-2 @4xl:gap-x-(--page-section-gap) @4xl:space-y-0",
                !fieldsOpen && "opacity-55",
              )}
            >
              <div hidden={onboarding && phase === "about"} className="space-y-3">
                {onboarding && (
                  <h2
                    ref={phase === "shows" ? partHeading : undefined}
                    tabIndex={-1}
                    className="type-section-title"
                  >
                    {t("publicProfileShowsHeading")}
                  </h2>
                )}
                <ProfileVisibilityFields
                  settings={settings}
                  onChange={update}
                  className=""
                  rows
                  participant={participant}
                />
              </div>
              <div
                hidden={onboarding && phase === "shows"}
                className="min-w-0 space-y-(--space-within-section)"
              >
                {onboarding && (
                  <h2
                    ref={phase === "about" ? partHeading : undefined}
                    tabIndex={-1}
                    className="type-section-title"
                  >
                    {t("publicProfileAboutHeading")}
                  </h2>
                )}
                <ProfileTextFields
                  participant={participant}
                  settings={settings}
                  onChange={update}
                  github={{
                    status: githubStatus.data ?? null,
                    linking,
                    onLink: () => void linkGithub(),
                  }}
                  className={
                    onboarding
                      ? "grid items-start gap-4 sm:grid-cols-2"
                      : "grid items-start gap-4 @xl:grid-cols-2"
                  }
                />
                {/* H56: only applicants' CVs reach sponsors. */}
                {participant && (!onboarding || profile.cv?.source === "application") && (
                  <CvField
                    cv={profile.cv}
                    ownerName={displayName(me, true)}
                    shareCv={settings.shareCv}
                    onShareChange={(shareCv) => update({ shareCv })}
                    onSaved={(next) => {
                      commit(next);
                      // A removed CV is no longer shared; drop a pending share too.
                      if (!next.cv) {
                        setEdits((current) =>
                          current?.shareCv ? { ...current, shareCv: false } : current,
                        );
                      }
                    }}
                  />
                )}
              </div>
            </fieldset>
          )}
        </fieldset>
      </div>
      {!onboarding && (
        <ContextualSaveBar
          dirty={dirty}
          pending={pending}
          disabled={photoBusy}
          onDiscard={() => {
            idempotencyKey.current = null;
            setSaveError(null);
            setEdits(null);
          }}
        />
      )}
      {onboarding && phase === "shows" && (
        <JourneyDock
          onBack={onboarding.published ? undefined : () => setPhase("why")}
          primary={{ label: t("onboardingContinue"), onClick: () => setPhase("about") }}
        />
      )}
      {onboarding && phase === "about" && (
        <JourneyDock
          pending={pending}
          onBack={() => setPhase("shows")}
          primary={{
            label: t(onboarding.published ? "onboardingContinue" : "networkingOnboardingCreate"),
            form: formId,
            loading: photoBusy || savingChoice === "create",
          }}
        />
      )}
    </form>
  );
}

function CvField({
  cv,
  ownerName,
  shareCv,
  onShareChange,
  onSaved,
}: {
  cv: PublicProfile["cv"];
  ownerName: string;
  shareCv: boolean;
  onShareChange: (shareCv: boolean) => void;
  onSaved: (profile: PublicProfile) => void;
}) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const hintId = useId();
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const locked = cv?.source === "application";

  function fail(message: string, title: string) {
    setError(message);
    toast.error(message, title);
  }

  async function upload(file: File) {
    setError(null);
    if (file.type !== "application/pdf" || file.size > CV_MAX_BYTES) {
      fail(t("cvFileHint"), t("toastUploadCv"));
      return;
    }
    setBusy("upload");
    try {
      const body = new FormData();
      body.append("file", file);
      onSaved(await apiUpload<PublicProfile>(OWN_CV_PATH, body));
      toast.success(t("cvUploaded"), { compactTitle: t("toastUploadCv") });
    } catch (err) {
      fail(apiErrorText(err, t, t("couldNotUploadCv")), t("toastUploadCv"));
    } finally {
      setBusy(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove() {
    setError(null);
    setBusy("remove");
    try {
      onSaved(await api.delete<PublicProfile>(OWN_CV_PATH));
      toast.success(t("cvRemoved"), { compactTitle: t("toastRemoveCv") });
    } catch (err) {
      fail(apiErrorText(err, t, t("couldNotRemoveCv")), t("toastRemoveCv"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <fieldset className="min-w-0 space-y-3" aria-labelledby={headingId}>
      <span id={headingId} className="block type-label">
        {t("publicProfileCv")}
      </span>
      {locked ? null : (
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        {cv ? (
          <>
            <CvViewer
              path={OWN_CV_PATH}
              name={ownerName}
              notFoundTitle={t("noFileUploadedPeriod")}
              trigger={
                <PlainButton
                  type="button"
                  className="button-interaction inline-flex min-h-(--target-min) min-w-0 max-w-full items-center gap-2 text-sm underline-offset-4 hover:underline"
                >
                  <FilePdfIcon
                    aria-hidden="true"
                    className="text-muted-foreground size-4 shrink-0"
                  />
                  <span className="min-w-0 truncate">{cv.filename}</span>
                </PlainButton>
              }
            />
            {locked ? null : (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  loading={busy === "upload"}
                  disabled={busy !== null}
                  aria-describedby={hintId}
                  onClick={() => inputRef.current?.click()}
                >
                  <UploadSimpleIcon aria-hidden="true" />
                  {t("replaceCv")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  loading={busy === "remove"}
                  disabled={busy !== null}
                  onClick={remove}
                >
                  <TrashIcon aria-hidden="true" />
                  {t("removeCv")}
                </Button>
              </div>
            )}
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            loading={busy === "upload"}
            disabled={busy !== null}
            aria-describedby={hintId}
            onClick={() => inputRef.current?.click()}
          >
            <UploadSimpleIcon aria-hidden="true" />
            {t("uploadCv")}
          </Button>
        )}
      </div>
      <p
        id={hintId}
        role={error ? "alert" : undefined}
        className={error ? "text-destructive text-sm" : "text-muted-foreground text-xs"}
      >
        {error ?? t(locked ? "cvFromApplication" : "cvFileHint")}
      </p>
      {cv && (
        <SwitchRow checked={shareCv} onChange={onShareChange} label={t("publicProfileShareCv")} />
      )}
    </fieldset>
  );
}
