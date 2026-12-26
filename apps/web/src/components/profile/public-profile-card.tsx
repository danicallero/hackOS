"use client";

import { EVENTS, REALTIME_SCOPES } from "@hackos/shared/events";
import { OWN_CV_PATH, publicName } from "@hackos/shared/guided-profile";
import { savedSocials } from "@hackos/shared/social-links";
import { FilePdfIcon } from "@phosphor-icons/react/dist/csr/FilePdf";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { useEffect, useId, useRef, useState } from "react";
import { overLimit } from "@/components/common/character-count";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { SwitchRow } from "@/components/common/form-rows";
import { LoadFailure } from "@/components/common/load-failure";
import { PlainButton } from "@/components/common/plain-button";
import { CvViewer } from "@/components/profile/cv-viewer";
import { ProfilePhoto } from "@/components/profile/profile-photo";
import {
  BIO_MAX,
  type GithubAccountStatus,
  ProfileTextFields,
  ProfileVisibilityFields,
  type PublicProfile,
  profileBody,
  type Settings,
  settingsFrom,
} from "@/components/profile/public-profile-form";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useOwnHelperProfile } from "@/hooks/use-own-helper-profile";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { ApiError, api, apiUpload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { openGithubLink } from "@/lib/github-link";
import { useLocale } from "@/lib/i18n";
import { attendsAsParticipant } from "@/lib/onboarding";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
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
      return JSON.stringify(savedSocials(a.socials)) === JSON.stringify(savedSocials(b.socials));
    }
    return typeof a[key] === "string"
      ? String(a[key]).trim() === String(b[key]).trim()
      : a[key] === b[key];
  });
}

/**
 * #934, #935. Without event access the API answers 403 and the section stays hidden. The global
 * `directory` topic would wake every open profile on any attendee's write (docs/directory.md), so
 * refreshes ride the personal stream.
 */
export function PublicProfileCard({
  onDirtyChange,
  onSaved,
}: {
  /** Lets the profile's section list mark a section that holds unsaved edits. */
  onDirtyChange?: (dirty: boolean) => void;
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
  const [edits, setEdits] = useState<Settings | null>(null);
  const formId = useId();
  const [pending, setPending] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // One key per pending change set, so a retried save replays instead of re-applying.
  const idempotencyKey = useRef<{ key: string; directoryVisible: boolean } | null>(null);

  const latest = data && (!saved || data.generation >= saved.generation) ? data : saved;
  const profile = latest?.profile ?? null;
  const latestProfile = useRef(profile);
  latestProfile.current = profile;
  const stored = profile ? settingsFrom(profile) : null;
  const settings = edits ?? stored;
  const dirty = Boolean(stored && settings && !sameSettings(settings, stored, helperPublished));
  const fieldsOpen = Boolean(settings?.directoryVisible || helperPublished);
  const githubStatus = useServerResource<GithubAccountStatus>(
    ["me-github"],
    (signal) => api.get<GithubAccountStatus>("/api/me/github", { signal }),
    { enabled: fieldsOpen },
  );
  // Linking GitHub leaves the page: edits wait in this tab's storage for the return.
  const [linking, setLinking] = useState(false);
  const draftKey = me ? `github-link:profile:${me.id}` : null;
  useUnsavedChangesGuard(dirty && !linking);

  useEffect(() => {
    if (!draftKey) return;
    const draft = sessionStorage.getItem(draftKey);
    if (!draft) return;
    sessionStorage.removeItem(draftKey);
    setEdits((JSON.parse(draft) as { edits: Settings | null }).edits);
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
    if (!error || (error instanceof ApiError && error.status === 403)) return null;
    return (
      <LoadFailure
        title={t("couldNotLoadPublicProfile")}
        error={error}
        onRetry={() => refetch("retry")}
      />
    );
  }

  function update(patch: Partial<Settings>) {
    idempotencyKey.current = null;
    setSaveError(null);
    setEdits((current) => {
      const next = { ...(current ?? (stored as Settings)), ...patch };
      // Back to the stored settings (hidden edits are discarded): follow refreshes again.
      const matchesStored = sameSettings(next, stored as Settings, helperPublished);
      // #935: empty link rows are editor state even though they are not saved.
      const sameLinkRows = JSON.stringify(next.socials) === JSON.stringify(stored?.socials);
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
    void save();
  }

  async function save() {
    if (!settings || !stored) return;
    const directoryVisible = settings.directoryVisible;
    // Turning the opt-in off keeps the stored public fields: nothing hidden is
    // published. A published helper still edits them for the help desk (H61).
    const body =
      directoryVisible || helperPublished ? settings : { ...stored, directoryVisible: false };
    if (overLimit(body.bio, BIO_MAX)) {
      focusFirstInvalid(document.getElementById(formId));
      return;
    }
    setPending(true);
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
      const next = await api.put<PublicProfile>("/api/me/public-profile", profileBody(body), {
        headers: { "Idempotency-Key": idempotencyKey.current.key },
      });
      idempotencyKey.current = null;
      commit(next);
      setEdits(null);
      onSaved?.();
      toast.success(t("publicProfileSaved"), { compactTitle: t("toastSavePublicProfile") });
    } catch (err) {
      setSaveError(apiErrorText(err, t, t("couldNotSavePublicProfile")));
    } finally {
      setPending(false);
    }
  }

  async function linkGithub() {
    if (!draftKey) return;
    setLinking(true);
    sessionStorage.setItem(draftKey, JSON.stringify({ edits }));
    try {
      await openGithubLink("public-profile");
    } catch (err) {
      sessionStorage.removeItem(draftKey);
      setLinking(false);
      toast.error(apiErrorText(err, t, t("githubLinkFailed")), { compactTitle: "GitHub" });
    }
  }

  return (
    <form noValidate id={formId} className="@container min-w-0" onSubmit={onSubmit}>
      <div className="space-y-(--space-within-section)">
        {/* Locked while saving, so no edit is lost when the response lands. */}
        <fieldset disabled={pending} className="min-w-0 space-y-(--space-within-section)">
          <div className="flex min-w-0 items-center gap-4">
            <ProfilePhoto publicProfile={{ onShown: photoShown, onBusyChange: setPhotoBusy }} />
            <div className="min-w-0">
              <p className="truncate type-row-title">
                {[me.name, me.surname].filter(Boolean).join(" ")}
              </p>
              <p className="text-muted-foreground truncate text-sm">{me.email}</p>
            </div>
          </div>
          <SwitchRow
            plain
            labelClassName="font-semibold"
            checked={settings.directoryVisible}
            onCheckedChange={(directoryVisible) => update({ directoryVisible })}
            label={t("publicProfileVisible")}
            hint={t("publicProfileAudience")}
          />
          {!settings.directoryVisible && helperPublished && (
            <p className="text-muted-foreground text-sm">{t("publicProfileHelpDeskOnly")}</p>
          )}
          {!fieldsOpen && (
            <p className="text-muted-foreground text-sm">{t("publicProfileFieldsOffHint")}</p>
          )}
          {/* What sharing would show stays in view while it is off, but cannot be edited. */}
          <fieldset
            disabled={!fieldsOpen}
            className={cn(
              "min-w-0 space-y-(--space-within-section) transition-opacity",
              "@4xl:grid @4xl:grid-cols-2 @4xl:gap-x-(--column-gap) @4xl:space-y-0",
              !fieldsOpen && "opacity-55",
            )}
          >
            <div className="space-y-3">
              <ProfileVisibilityFields
                settings={settings}
                onChange={update}
                className=""
                rows
                participant={participant}
              />
            </div>
            <div className="min-w-0 space-y-(--space-within-section)">
              <ProfileTextFields
                participant={participant}
                settings={settings}
                onChange={update}
                github={{
                  status: githubStatus.data ?? null,
                  linking,
                  onLink: () => void linkGithub(),
                }}
                className="grid items-start gap-4 @xl:grid-cols-2"
              />
              {/* H56: only applicants' CVs reach sponsors. */}
              {participant && (
                <CvField
                  cv={profile.cv}
                  ownerName={publicName(me, true)}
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
        </fieldset>
      </div>
      <ContextualSaveBar
        dirty={dirty}
        pending={pending}
        disabled={photoBusy}
        error={saveError}
        onDiscard={() => {
          idempotencyKey.current = null;
          setSaveError(null);
          setEdits(null);
        }}
      />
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
                  variant="outline"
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
      {error ? (
        <FieldError id={hintId}>{error}</FieldError>
      ) : (
        <Hint id={hintId}>{t(locked ? "cvFromApplication" : "cvFileHint")}</Hint>
      )}
      {cv && (
        <SwitchRow
          plain
          label={t("publicProfileShareCv")}
          labelClassName="font-medium"
          checked={shareCv}
          onCheckedChange={onShareChange}
        />
      )}
    </fieldset>
  );
}
