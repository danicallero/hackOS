"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { MyHelperProfile } from "@/app/(app)/help-desk/model";
import { TopicsPicker } from "@/app/(app)/help-desk/shared";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { FormActions } from "@/components/common/form-actions";
import { FieldError } from "@/components/common/form-rows";
import { InfoHint } from "@/components/common/info-hint";
import { MultiSelect } from "@/components/common/multi-select";
import { Spinner } from "@/components/common/spinner";
import { ShareToggleCard } from "@/components/profile/public-profile-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useHelperProfileOf } from "@/hooks/use-own-helper-profile";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { type MentorProfile, readMentorProfile, saveMentorProfile } from "@/lib/mentor-profile";
import type { SaveState } from "@/lib/save-state";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

/**
 * Mentoring: one publication switch for being a mentor, which publishes both the
 * mentor profile (what a badge scan shows) and, for a helper, the help desk
 * profile (H61). It edits the areas, and in My profile the help desk's challenge
 * alerts and categories; availability is passed in `extra`. Bio, headline, photo
 * and links stay in the public profile. Publication does not depend on the
 * networking opt-in. Renders nothing for someone who can do neither.
 */
type AlertScope = "all" | "own" | "some";

export function MentorProfileEditor({
  onSaved,
  onDirtyChange,
  actions,
  submitLabel,
  extra,
  subjectId,
  guidedPhase,
  publishOnSave = false,
  saveBar = false,
}: {
  onSaved?: (profile: MentorProfile) => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Extra trailing actions (onboarding's Skip / Later). */
  actions?: React.ReactNode;
  /** Guided flow: one always-enabled primary action instead of Save. */
  submitLabel?: string;
  /** More to fill in before the actions (the onboarding step adds the venue plan). */
  extra?: React.ReactNode;
  /** User management: edit this person's profile instead of the caller's. */
  subjectId?: number;
  /**
   * Onboarding splits the form into parts shown one at a time (the rest stay mounted, so
   * nothing typed is lost) and drops the switch and the actions: the host owns the buttons.
   */
  guidedPhase?: "what" | "when";
  /** Saving publishes: in the guided flow reaching the end is the opt-in. */
  publishOnSave?: boolean;
  /** On a settings page (docs/ui-standard.md T4) Save lives in the contextual save bar. */
  saveBar?: boolean;
}) {
  const { t } = useLocale();
  const labelId = useId();
  const profile = useServerResource(["me", "mentor-profile", subjectId], (signal) =>
    readMentorProfile(signal, subjectId),
  );
  const own = useHelperProfileOf(subjectId);
  const { canAny } = useSessionContext();
  const [published, setPublished] = useState<boolean | null>(null);
  const [topics, setTopics] = useState<MyHelperProfile["topics"] | null>(null);
  const [challengeIds, setChallengeIds] = useState<number[] | null>(null);
  const [ownOnly, setOwnOnly] = useState<boolean | null>(null);
  // "Some challenges" chosen before any challenge is picked.
  const [picking, setPicking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stored = profile.data;
  const helper = own.data?.eligible ? own.data : null;
  const storedPublished = Boolean(stored?.published || helper?.published);
  const shownPublished = published ?? storedPublished;
  const shownTopics = topics ?? helper?.topics ?? [];
  const shownChallenges = challengeIds ?? helper?.challengeIds ?? [];
  const shownOwnOnly = ownOnly ?? helper?.ownChallengesOnly ?? false;
  const dirty =
    stored !== null &&
    (shownPublished !== storedPublished ||
      shownOwnOnly !== (helper?.ownChallengesOnly ?? false) ||
      shownTopics.map((topic) => topic.id).join() !==
        (helper?.topics ?? []).map((topic) => topic.id).join() ||
      shownChallenges.join() !== (helper?.challengeIds ?? []).join());
  useUnsavedChangesGuard(dirty);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  if (profile.error)
    return (
      <ContextualError
        message={apiErrorText(profile.error, t, t("couldNotLoadMentorProfile"))}
        onRetry={profile.reload}
      />
    );
  if (!stored || own.loading) return <Spinner className="size-5" />;
  if (!stored.eligible && !helper) return null;

  const alertScope: AlertScope = shownOwnOnly
    ? "own"
    : picking || shownChallenges.length > 0
      ? "some"
      : "all";
  function chooseScope(scope: AlertScope) {
    setOwnOnly(scope === "own");
    setPicking(scope === "some");
    if (scope === "all") setChallengeIds([]);
  }

  const canBrowse = canAny(
    CAPABILITIES.HELPDESK_REQUEST,
    CAPABILITIES.HELPDESK_OFFER,
    CAPABILITIES.HELPDESK_COVERAGE,
  );
  // User management can unpublish, never publish: that is the person's own consent.
  const ownConsentOnly = subjectId !== undefined && !storedPublished;
  const state: SaveState = error ? "error" : dirty ? "unsaved" : "saved";

  function resetDraft() {
    setPublished(null);
    setTopics(null);
    setChallengeIds(null);
    setOwnOnly(null);
    setPicking(false);
  }

  const viewPublished = helper?.published && canBrowse && (
    <Button asChild variant={saveBar ? "outline" : "ghost"}>
      <Link href={`/help-desk/helpers/${helper.preview.userId}`}>{t("helpDeskViewPublished")}</Link>
    </Button>
  );

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      // One switch, both profiles: each side is written only when this person has it.
      const publishNow = publishOnSave || shownPublished;
      const [saved, savedHelper] = await Promise.all([
        stored?.eligible ? saveMentorProfile(publishNow, subjectId) : Promise.resolve(stored),
        helper
          ? api.put<MyHelperProfile>(
              subjectId === undefined
                ? "/api/me/helper-profile"
                : `/api/users/${subjectId}/helper-profile`,
              {
                published: publishNow,
                topicIds: shownTopics.map((topic) => topic.id),
                challengeIds: shownChallenges,
                ...(ownOnly === null ? {} : { ownChallengesOnly: ownOnly }),
              },
            )
          : Promise.resolve(null),
      ]);
      if (!saved) throw new Error("mentor profile missing");
      profile.mutate(saved);
      if (savedHelper) {
        own.mutate(savedHelper);
        // H66: what each request offers this person depends on their published profile.
        expireServerStatePrefix(["helpdesk", "home"]);
        expireServerStatePrefix(["helpdesk", "request"]);
      }
      resetDraft();
      toast.success(t("mentorProfileSaved"));
      onSaved?.(saved);
    } catch (cause) {
      setError(apiErrorText(cause, t, t("couldNotSaveMentorProfile")));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={save}
      className="space-y-(--page-section-gap)"
      aria-label={t("mentorProfileTitle")}
    >
      {!guidedPhase && (
        <ShareToggleCard
          checked={shownPublished}
          onChange={setPublished}
          label={t("mentorPublish")}
          hint={ownConsentOnly ? t("mentorPublishOwnConsent") : t("mentorPublishHint")}
          disabled={ownConsentOnly}
        />
      )}
      {saveBar && viewPublished && <div>{viewPublished}</div>}
      <div hidden={guidedPhase === "when"} className="space-y-(--page-section-gap)">
        {helper && (
          <div className="space-y-2">
            <div className="flex items-center gap-1">
              <Label htmlFor={`${labelId}-knowledge`}>{t("mentorExpertise")}</Label>
              <InfoHint label={t("mentorExpertise")}>{t("categoriesExplainer")}</InfoHint>
            </div>
            <TopicsPicker
              id={`${labelId}-knowledge`}
              value={shownTopics}
              onChange={setTopics}
              disabled={pending}
              allowAdd
            />
          </div>
        )}
        {helper && (helper.company || helper.challengeOptions.length > 0) && (
          <div className="space-y-2">
            <Label htmlFor={`${labelId}-alerts`}>{t("helpDeskAlertScope")}</Label>
            {/* H66: one choice over the stored pair (own company only, or a challenge list; none is every request). */}
            <Select
              value={alertScope}
              onValueChange={(scope) => chooseScope(scope as AlertScope)}
              disabled={pending}
            >
              <SelectTrigger id={`${labelId}-alerts`} className="w-full sm:w-auto">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("helpDeskAlertAll")}</SelectItem>
                {helper.company && (
                  <SelectItem value="own">
                    {t("helpDeskAlertOwn", { company: helper.company })}
                  </SelectItem>
                )}
                {helper.challengeOptions.length > 0 && (
                  <SelectItem value="some">{t("helpDeskAlertSome")}</SelectItem>
                )}
              </SelectContent>
            </Select>
            {alertScope === "some" && (
              <>
                <MultiSelect
                  id={`${labelId}-challenges`}
                  aria-label={t("helpDeskAlertSome")}
                  options={helper.challengeOptions.map((option) => ({
                    value: String(option.id),
                    label: option.name,
                  }))}
                  value={shownChallenges.map(String)}
                  onChange={(values) => setChallengeIds(values.map(Number))}
                  placeholder={t("helpDeskPickChallenges")}
                  searchPlaceholder={t("helpDeskSearchChallenges")}
                  disabled={pending}
                />
                <p className="text-muted-foreground text-sm text-pretty">
                  {t("helpDeskChallengesVisibleNote")}
                </p>
              </>
            )}
          </div>
        )}
      </div>
      <div hidden={guidedPhase === "what"}>{extra}</div>
      {error && <FieldError className="pb-0">{error}</FieldError>}
      {!guidedPhase &&
        (saveBar ? (
          <ContextualSaveBar
            dirty={dirty}
            pending={pending}
            onDiscard={() => {
              setError(null);
              resetDraft();
            }}
          />
        ) : (
          <FormActions
            pending={pending}
            state={state}
            disabled={!dirty}
            secondaryActions={
              <>
                {actions}
                {viewPublished}
              </>
            }
            submitLabel={submitLabel}
          />
        ))}
    </form>
  );
}
