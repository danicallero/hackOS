"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { type Ref, useEffect, useId, useImperativeHandle, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { FormActions } from "@/components/common/form-actions";
import { CheckboxRow, SwitchRow } from "@/components/common/form-rows";
import { InfoHint } from "@/components/common/info-hint";
import { LoadFailure } from "@/components/common/load-failure";
import { MultiSelect } from "@/components/common/multi-select";
import { TopicsPicker } from "@/components/help-desk/shared";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useHelperProfileOf } from "@/hooks/use-own-helper-profile";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { MyHelperProfile } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { type MentorProfile, readMentorProfile, saveMentorProfile } from "@/lib/mentor-profile";
import type { SaveState } from "@/lib/save-state";
import { expireServerStatePrefix } from "@/lib/server-state";
import { useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";

/**
 * H61: one switch publishes both the mentor profile and, for a helper, the help desk profile.
 * Publication does not depend on the networking opt-in.
 */
type AlertScope = "all" | "own" | "some";

export interface MentorProfileHandle {
  /** Resolves to why it failed, or null. */
  save: () => Promise<string | null>;
  discard: () => void;
}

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
  controller,
}: {
  onSaved?: (profile: MentorProfile) => void;
  onDirtyChange?: (dirty: boolean) => void;
  actions?: React.ReactNode;
  submitLabel?: string;
  extra?: React.ReactNode;
  /** User management: edit this person's profile instead of the caller's. */
  subjectId?: number;
  /** Parts not shown stay mounted, so nothing typed is lost. */
  guidedPhase?: "what" | "when";
  /** Saving publishes: in the guided flow reaching the end is the opt-in. */
  publishOnSave?: boolean;
  /** On a settings page (docs/ui-standard.md T4) Save lives in the contextual save bar. */
  saveBar?: boolean;
  /** The page saves this form together with its own, from one save bar. */
  controller?: Ref<MentorProfileHandle>;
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
  useImperativeHandle(controller, () => ({
    save,
    discard: () => {
      setError(null);
      resetDraft();
    },
  }));

  if (profile.error)
    return (
      <LoadFailure
        title={t("couldNotLoadMentorProfile")}
        error={profile.error}
        onRetry={profile.reload}
      />
    );
  if (!stored || own.loading) return <Spinner className="size-5" label={t("loading")} />;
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
    <LinkButton variant="outline" href={`/help-desk/helpers/${helper.preview.userId}`}>
      {t("helpDeskViewPublished")}
    </LinkButton>
  );

  async function save(): Promise<string | null> {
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
      return null;
    } catch (cause) {
      const message = apiErrorText(cause, t, t("couldNotSaveMentorProfile"));
      setError(message);
      return message;
    } finally {
      setPending(false);
    }
  }

  const publishing = {
    checked: shownPublished,
    onCheckedChange: setPublished,
    label: t("mentorPublish"),
    hint: ownConsentOnly ? t("mentorPublishOwnConsent") : t("mentorPublishHint"),
    disabled: ownConsentOnly,
  };
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      className="space-y-(--space-within-section)"
      aria-label={t("mentorProfileTitle")}
    >
      {!guidedPhase &&
        (saveBar ? (
          <SwitchRow plain labelClassName="font-semibold" {...publishing} />
        ) : (
          <CheckboxRow {...publishing} />
        ))}
      {(saveBar || controller) && viewPublished && <div>{viewPublished}</div>}
      <div hidden={guidedPhase === "when"} className="space-y-(--space-within-section)">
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
            <Label htmlFor={`${labelId}-alerts`} required>
              {t("helpDeskAlertScope")}
            </Label>
            {/* H66: one choice over the stored pair (own company only, or a challenge list; none is every request). */}
            <Select
              value={alertScope}
              onValueChange={(scope) => chooseScope(scope as AlertScope)}
              disabled={pending}
            >
              <SelectTrigger id={`${labelId}-alerts`} aria-required className="w-full sm:w-auto">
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
      {error && !controller && (guidedPhase || !saveBar) && <ContextualError message={error} />}
      {!guidedPhase &&
        !controller &&
        (saveBar ? (
          <ContextualSaveBar
            dirty={dirty}
            pending={pending}
            error={error}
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
