"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useId, useRef, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { AlertModal } from "@/components/common/alert-modal";
import { overLimit } from "@/components/common/character-count";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { SwitchRow } from "@/components/common/form-rows";
import { LoadFailure } from "@/components/common/load-failure";
import { MoreMenu } from "@/components/common/more-menu";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { CvViewer } from "@/components/profile/cv-viewer";
import type { MentorProfileHandle } from "@/components/profile/mentor-profile-editor";
import {
  BIO_MAX,
  DirectoryCard,
  ProfileTextFields,
  ProfileVisibilityFields,
  type PublicProfile,
  type Settings,
  savedLinks,
  settingsFrom,
} from "@/components/profile/public-profile-form";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import type { UserDetail } from "@/lib/types";
import { StaffMentoring } from "./staff-mentoring";

/** Consent stays with the owner (#935). */
export function PublicProfileTab({
  user,
  onUpdated,
}: {
  user: UserDetail;
  onUpdated: () => unknown;
}) {
  const { t } = useLocale();
  const canEdit = useCan(CAPABILITIES.USERS_WRITE);
  const path = `/api/users/${user.id}/public-profile`;
  const generation = useRef(0);
  const {
    data,
    error: loadError,
    refetch,
  } = useLiveQuery<{ generation: number; profile: PublicProfile }>(
    async (signal) => {
      const startedAt = generation.current;
      return { generation: startedAt, profile: await api.get<PublicProfile>(path, { signal }) };
    },
    domainScope(SSE_TOPICS.IDENTITY),
    [EVENTS.DOMAIN_CHANGED],
    {
      queryKey: [user.id, user.image],
      resourceKey: ["users", user.id, "public-profile", user.image],
    },
  );
  const [saved, setSaved] = useState<{ generation: number; profile: PublicProfile } | null>(null);
  const [edits, setEdits] = useState<Settings | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<"sharing" | "photo" | "cv" | null>(null);
  const latest = data && (!saved || data.generation >= saved.generation) ? data : saved;
  const profile = latest?.profile;
  const stored = profile ? settingsFrom(profile) : null;
  const settings = edits ?? stored;
  const dirty = Boolean(
    stored &&
      settings &&
      JSON.stringify({ ...settings, socials: savedLinks(settings.socials) }) !==
        JSON.stringify({ ...stored, socials: savedLinks(stored.socials) }),
  );
  useUnsavedChangesGuard(dirty);
  const formId = useId();
  const mentoring = useRef<MentorProfileHandle>(null);
  const [mentoringDirty, setMentoringDirty] = useState(false);
  const unsaved = dirty || mentoringDirty;

  async function saveAll() {
    // Each part keeps its own unsaved edits when it fails, so what did save is not sent again.
    if (dirty) {
      try {
        await mutate("save");
      } catch {
        return;
      }
    }
    if (!mentoringDirty) return;
    setPending(true);
    setError((await mentoring.current?.save()) ?? null);
    setPending(false);
  }

  function update(patch: Partial<Settings>) {
    setError(null);
    setEdits({ ...(settings as Settings), ...patch });
  }

  async function write(body: Settings) {
    return api.put<PublicProfile>(path, {
      ...body,
      headline: body.headline.trim() || null,
      locationNote: body.locationNote.trim() || null,
      bio: body.bio.trim() || null,
      socials: savedLinks(body.socials),
    });
  }

  async function mutate(action: "save" | "sharing" | "photo" | "cv") {
    if (!settings || !stored || pending) return;
    setPending(true);
    setError(null);
    try {
      let next: PublicProfile;
      if (action === "photo") {
        await api.delete(`/api/users/${user.id}/photo`);
        next = await api.get<PublicProfile>(path);
        void onUpdated();
      } else if (action === "cv") {
        next = await api.delete<PublicProfile>(`${path}/cv`);
      } else {
        next = await write(
          action === "sharing" ? { ...stored, directoryVisible: false } : settings,
        );
      }
      generation.current += 1;
      setSaved({ generation: generation.current, profile: next });
      // Moderation keeps other unsaved edits, but a deleted CV cannot stay shared.
      if (action === "save") setEdits(null);
      else if (action === "sharing")
        setEdits((current) => (current ? { ...current, directoryVisible: false } : null));
      else if (action === "cv")
        setEdits((current) => (current ? { ...current, shareCv: false } : null));
    } catch (err) {
      setError(apiErrorText(err, t, t("couldNotSavePublicProfile")));
      throw err;
    } finally {
      setPending(false);
    }
  }

  if (!profile || !settings) {
    return loadError ? (
      <LoadFailure
        title={t("couldNotLoadPublicProfile")}
        error={loadError}
        onRetry={() => refetch("retry")}
      />
    ) : (
      <SkeletonRegion>
        <SkeletonForm fields={4} />
      </SkeletonRegion>
    );
  }

  return (
    <>
      <form
        id={formId}
        noValidate
        className="max-w-4xl"
        onSubmit={(event) => {
          event.preventDefault();
          if (overLimit(settings.bio, BIO_MAX)) {
            focusFirstInvalid(event.currentTarget);
            return;
          }
          void saveAll();
        }}
      >
        <div className="space-y-(--space-within-section) pt-4">
          <p className="text-muted-foreground text-sm">
            {t(profile.directoryVisible ? "publicProfileShared" : "publicProfileNotShared")}
          </p>
          {error && !unsaved && <ContextualError message={error} />}
          <DirectoryCard entry={profile.preview} />
          {profile.cv && (
            <CvViewer
              path={`${path}/cv`}
              name={profile.preview.displayName}
              trigger={
                <Button type="button" variant="outline">
                  {t("viewCv")}
                </Button>
              }
            />
          )}
          {canEdit && (
            <>
              <ActionGroup>
                {profile.directoryVisible && (
                  <ModerationConfirm
                    open={removing === "sharing"}
                    onOpenChange={(open) => setRemoving(open ? "sharing" : null)}
                    title={t("publicProfileStopSharingConfirm")}
                    description={t("publicProfileStopSharingDesc")}
                    label={t("publicProfileStopSharing")}
                    pending={pending}
                    trigger={
                      <Button type="button" variant="outline" disabled={pending}>
                        {t("publicProfileStopSharing")}
                      </Button>
                    }
                    onConfirm={() => mutate("sharing")}
                  />
                )}
                {(user.image || profile.cv?.source === "upload") && (
                  <MoreMenu disabled={pending}>
                    {user.image && (
                      <DropdownMenuItem variant="destructive" onSelect={() => setRemoving("photo")}>
                        <TrashIcon aria-hidden="true" />
                        {t("removePhoto")}
                      </DropdownMenuItem>
                    )}
                    {profile.cv?.source === "upload" && (
                      <DropdownMenuItem variant="destructive" onSelect={() => setRemoving("cv")}>
                        <TrashIcon aria-hidden="true" />
                        {t("removeCv")}
                      </DropdownMenuItem>
                    )}
                  </MoreMenu>
                )}
              </ActionGroup>
              <ModerationConfirm
                open={removing === "photo"}
                onOpenChange={(open) => setRemoving(open ? "photo" : null)}
                title={t("publicProfileRemovePhotoConfirm")}
                description={t("publicProfileRemovePhotoDesc")}
                label={t("removePhoto")}
                pending={pending}
                onConfirm={() => mutate("photo")}
              />
              <ModerationConfirm
                open={removing === "cv"}
                onOpenChange={(open) => setRemoving(open ? "cv" : null)}
                title={t("publicProfileRemoveCvConfirm")}
                description={t("publicProfileRemoveCvDesc")}
                label={t("removeCv")}
                pending={pending}
                onConfirm={() => mutate("cv")}
              />
              <fieldset disabled={pending} className="min-w-0 space-y-4">
                <ProfileVisibilityFields
                  settings={settings}
                  onChange={update}
                  className="grid items-start gap-4 sm:grid-cols-3"
                />
                <ProfileTextFields
                  settings={settings}
                  onChange={update}
                  className="grid items-start gap-4 sm:grid-cols-2"
                />
                {profile.cv && (
                  <SwitchRow
                    plain
                    labelClassName="font-medium"
                    checked={settings.shareCv}
                    onCheckedChange={(shareCv) => update({ shareCv })}
                    label={t("publicProfileShareCv")}
                  />
                )}
              </fieldset>
            </>
          )}
        </div>
      </form>
      {canEdit && (
        <>
          <StaffMentoring
            userId={user.id}
            controller={mentoring}
            onDirtyChange={setMentoringDirty}
          />
          <ContextualSaveBar
            form={formId}
            dirty={unsaved}
            pending={pending}
            error={error}
            onDiscard={() => {
              setError(null);
              setEdits(null);
              mentoring.current?.discard();
            }}
          />
        </>
      )}
    </>
  );
}

function ModerationConfirm({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  label,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger?: React.ReactNode;
  title: string;
  description: string;
  label: string;
  pending: boolean;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useLocale();
  return (
    <AlertModal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      cancelLabel={t("cancel")}
      confirmLabel={label}
      destructive
      pending={pending}
      trigger={trigger}
      onConfirm={() => {
        void onConfirm()
          .then(() => onOpenChange(false))
          // The failure shows in the form behind the dialog.
          .catch(() => onOpenChange(false));
      }}
    />
  );
}
