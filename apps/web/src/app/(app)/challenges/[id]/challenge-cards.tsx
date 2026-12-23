"use client";

import type { I18nText, Question } from "@hackos/shared/questions";
import { zodResolver } from "@hookform/resolvers/zod";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AlertModal } from "@/components/common/alert-modal";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { EmptyState } from "@/components/common/empty-state";
import { InfoHint } from "@/components/common/info-hint";
import { LoadFailure } from "@/components/common/load-failure";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { PageRow, RowList } from "@/components/common/page-section";
import { PublicationFormFields } from "@/components/common/publication-form-fields";
import { RecordLayout } from "@/components/common/record-layout";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { TranslateButton } from "@/components/common/translation-review";
import { UnderlineNav } from "@/components/common/underline-nav";
import {
  normalizePrizes,
  normalizeQuestions,
  PrizeBuilder,
} from "@/components/forms/questionnaire-builder";
import { ProjectPicker } from "@/components/projects/project-picker";
import { TrackTiming } from "@/components/projects/track-timing";
import {
  asPrizes as asChallengePrizes,
  ChallengeContent,
} from "@/components/public/challenge-view";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSaveError } from "@/hooks/use-save-error";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import { hasI18nText } from "@/lib/application-field-serialize";
import {
  asI18n,
  type Challenge,
  isScheduled,
  type Prize,
  textForDisplay,
  trimmedI18n,
} from "@/lib/challenges";
import { formatEventDate, fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { loadStaffProjectPage } from "@/lib/native-projects";
import { toast } from "@/lib/toast";
import { applyReviewedTexts, type ReviewedText, reviewTextsOf } from "@/lib/translations";
import { useUrlTab } from "@/lib/url-tab";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { EditorSection } from "../editor-section";
import { JudgingPanelSection } from "../judging-panel-section";
import { MandatoryField } from "../mandatory-field";
import { ChallengeQueueSection, ChallengeReviewsSection } from "./challenge-judging-record";
import { ChallengePreview } from "./challenge-preview";
import { VersionHistory } from "./version-history";
import { WinnerPublication } from "./winner-publication";

const optionalPositiveInt = z
  .string()
  .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) > 0), "Must be a positive number");

const editSchema = z.object({
  maxInWaitingArea: optionalPositiveInt,
  visibility: z.enum(["visible", "hidden"]),
  availableFrom: z.string(),
  mandatory: z.boolean(),
});
type EditValues = z.infer<typeof editSchema>;
const _CHALLENGE_BODY = "mx-auto w-full max-w-(--page-width-reading) space-y-(--page-section-gap)";
const CHALLENGE_TABS = ["content", "judging", "queue", "reviews", "winners", "publish"] as const;
const CHALLENGE_TAB_ALIASES = { prizes: "content", history: "publish" } as const;

function toFormValues(challenge: Challenge): EditValues {
  return {
    maxInWaitingArea:
      challenge.max_in_waiting_area != null ? String(challenge.max_in_waiting_area) : "",
    visibility: challenge.visibility,
    availableFrom: toDatetimeLocal(challenge.available_from),
    mandatory: challenge.mandatory ?? false,
  };
}

function asPrizes(value: Prize[] | null): Prize[] {
  return Array.isArray(value) ? value : [];
}

function asQuestions(value: Question[] | null): Question[] {
  return Array.isArray(value) ? value : [];
}

export function EditCard({
  challenge,
  canAdmin,
  canEditTiming,
  showJudgingRecord,
  onSaved,
  renderHeader,
  aside,
}: {
  challenge: Challenge;
  /** H40, H46 */
  showJudgingRecord: boolean;
  /** `preview` reads the unsaved values held here. */
  renderHeader: (actions: {
    preview: React.ReactNode;
    menuItems: React.ReactNode;
  }) => React.ReactNode;
  aside?: React.ReactNode;
  canAdmin: boolean;
  canEditTiming: boolean;
  onSaved: () => void | Promise<void>;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { tab: requestedTab, hrefFor } = useUrlTab({
    values: CHALLENGE_TABS,
    defaultValue: "content",
    aliases: CHALLENGE_TAB_ALIASES,
  });
  const showWinners = useWinnersRelevant(challenge.id, canAdmin);
  const hiddenTab =
    (requestedTab === "winners" && !showWinners) ||
    ((requestedTab === "queue" || requestedTab === "reviews") && !showJudgingRecord);
  const tab = hiddenTab ? "content" : requestedTab;
  const ownsData = tab === "winners" || tab === "queue" || tab === "reviews";
  const [prizes, setPrizes] = useState<Prize[]>(asPrizes(challenge.prizes));
  const [questions, setQuestions] = useState<Question[]>(
    asQuestions(challenge.judging_panel_criteria),
  );
  const [titleI18n, setTitleI18n] = useState<I18nText>(
    asI18n(challenge.title_i18n ?? challenge.title, textForDisplay(challenge.title)),
  );
  const [descriptionI18n, setDescriptionI18n] = useState<I18nText>(
    asI18n(
      challenge.description_i18n ?? challenge.description,
      textForDisplay(challenge.description),
    ),
  );
  const [criteriaI18n, setCriteriaI18n] = useState<I18nText>(
    asI18n(challenge.criteria_i18n ?? challenge.criteria, textForDisplay(challenge.criteria)),
  );
  const [observations, setObservations] = useState(challenge.observations ?? "");
  const form = useForm<EditValues>({
    mode: "onBlur",
    reValidateMode: "onBlur",
    resolver: zodResolver(editSchema),
    defaultValues: toFormValues(challenge),
  });
  const [scheduledPublish, setScheduledPublish] = useState(
    challenge.visibility === "hidden" && Boolean(challenge.available_from),
  );
  const { reset } = form;
  const [titleMissing, setTitleMissing] = useState(false);
  const _visibility = form.watch("visibility");

  const resetEdits = useCallback(() => {
    reset(toFormValues(challenge));
    setTitleMissing(false);
    setScheduledPublish(challenge.visibility === "hidden" && Boolean(challenge.available_from));
    setPrizes(asPrizes(challenge.prizes));
    setObservations(challenge.observations ?? "");
    setQuestions(asQuestions(challenge.judging_panel_criteria));
    setTitleI18n(asI18n(challenge.title_i18n ?? challenge.title, textForDisplay(challenge.title)));
    setDescriptionI18n(
      asI18n(
        challenge.description_i18n ?? challenge.description,
        textForDisplay(challenge.description),
      ),
    );
    setCriteriaI18n(
      asI18n(challenge.criteria_i18n ?? challenge.criteria, textForDisplay(challenge.criteria)),
    );
  }, [challenge, reset]);
  useEffect(resetEdits, [resetEdits]);
  useEffect(() => {
    if (titleMissing && tab === "content") document.getElementById("challenge-title")?.focus();
  }, [titleMissing, tab]);
  const { saveError, failSave, clearSaveError } = useSaveError(
    JSON.stringify([
      form.watch(),
      titleI18n,
      descriptionI18n,
      criteriaI18n,
      prizes,
      questions,
      observations,
    ]),
  );

  async function onSubmit(values: EditValues) {
    const canEditGeneral = canAdmin || challenge.visibility !== "visible";
    if (!hasI18nText(titleI18n)) {
      setTitleMissing(true);
      if (tab !== "content") router.push(hrefFor("content"));
      return;
    }
    if (overLimit(observations, NOTES_MAX)) {
      failSave(t("challengeNotesTooLong"));
      return;
    }
    clearSaveError();
    try {
      const originalQuestions = asQuestions(challenge.judging_panel_criteria);
      const questionsChanged = JSON.stringify(questions) !== JSON.stringify(originalQuestions);
      await api.patch<Challenge>(`/api/challenges/${challenge.id}`, {
        ...(canEditGeneral
          ? {
              titleI18n: trimmedI18n(titleI18n),
              ...(hasI18nText(descriptionI18n)
                ? { descriptionI18n: trimmedI18n(descriptionI18n) }
                : { description: "", descriptionI18n: null }),
              ...(hasI18nText(criteriaI18n)
                ? { criteriaI18n: trimmedI18n(criteriaI18n) }
                : { criteria: null, criteriaI18n: null }),
              prizes: normalizePrizes(prizes),
            }
          : {}),
        observations,
        // The API rejects any patch that touches the criteria once judging has started (H44, #423).
        ...(questionsChanged ? { judgingPanelCriteria: normalizeQuestions(questions) } : {}),
        maxInWaitingArea: values.maxInWaitingArea ? Number(values.maxInWaitingArea) : null,
        ...(canAdmin
          ? {
              visibility: values.visibility,
              availableFrom: fromDatetimeLocal(values.availableFrom),
              mandatory: values.mandatory,
            }
          : {}),
      });
      await onSaved();
      toast.success(t("challengeUpdated"), { compactTitle: t("toastSaveChallenge") });
    } catch (err) {
      failSave(errorText(err, t, t("checkBuilderFields")));
    }
  }

  const contentTexts = (content: object) => reviewTextsOf(content, t);
  function applyTexts(approved: ReviewedText[]) {
    const next = applyReviewedTexts(
      { title: titleI18n, description: descriptionI18n, criteria: criteriaI18n },
      approved,
    );
    setTitleI18n(next.title);
    setDescriptionI18n(next.description);
    setCriteriaI18n(next.criteria);
  }

  const generalDisabled = !canAdmin && challenge.visibility === "visible";
  const initial = (i18n: unknown, plain: unknown) =>
    JSON.stringify(asI18n(i18n ?? plain, textForDisplay(plain as never)));
  const { dirtyFields } = form.formState;
  const dirtyTabs = {
    content:
      JSON.stringify(titleI18n) !== initial(challenge.title_i18n, challenge.title) ||
      JSON.stringify(descriptionI18n) !==
        initial(challenge.description_i18n, challenge.description) ||
      JSON.stringify(criteriaI18n) !== initial(challenge.criteria_i18n, challenge.criteria) ||
      JSON.stringify(prizes) !== JSON.stringify(asPrizes(challenge.prizes)) ||
      observations !== (challenge.observations ?? ""),
    judging:
      Boolean(dirtyFields.maxInWaitingArea) ||
      JSON.stringify(questions) !== JSON.stringify(asQuestions(challenge.judging_panel_criteria)),
    publish: Boolean(dirtyFields.visibility || dirtyFields.availableFrom || dirtyFields.mandatory),
  };
  const hasUnsavedChanges =
    form.formState.isDirty || dirtyTabs.content || dirtyTabs.judging || dirtyTabs.publish;

  const notes = (
    <NotesField
      id="challenge-observations"
      label={t("challengeObservations")}
      value={observations}
      onChange={setObservations}
    />
  );

  const preview = challenge.enterprise && (
    <ChallengePreview
      enterprise={challenge.enterprise}
      title={titleI18n}
      description={descriptionI18n}
      criteria={criteriaI18n}
      prizes={normalizePrizes(prizes) ?? []}
    />
  );

  const views = (
    <UnderlineNav
      label={t("challengeSections")}
      items={[
        { value: "content" as const, label: t("contentTabLabel"), unsaved: dirtyTabs.content },
        { value: "judging" as const, label: t("judgingTabLabel"), unsaved: dirtyTabs.judging },
        ...(showJudgingRecord
          ? [
              { value: "queue" as const, label: t("challengeQueueTab") },
              { value: "reviews" as const, label: t("navReviews") },
            ]
          : []),
        ...(showWinners ? [{ value: "winners" as const, label: t("winnersTabLabel") }] : []),
        { value: "publish" as const, label: t("publishTabLabel"), unsaved: dirtyTabs.publish },
      ].map(({ value, ...item }) => ({ ...item, href: hrefFor(value), current: tab === value }))}
    />
  );

  const menuItems = canAdmin && (
    <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
      <TrashIcon aria-hidden="true" />
      {t("deleteChallenge")}
    </DropdownMenuItem>
  );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
        <RecordLayout
          wide
          header={renderHeader({ preview, menuItems })}
          views={views}
          aside={aside}
        >
          {tab === "content" && (
            <div>
              {generalDisabled ? (
                <div className="space-y-(--page-section-gap) py-6">
                  <Alert>{t("publicContentFrozenDesc")}</Alert>
                  <ChallengeContent
                    description={textForDisplay(descriptionI18n, language)}
                    criteria={textForDisplay(criteriaI18n, language)}
                    prizes={asChallengePrizes(prizes)}
                  />
                  {notes}
                </div>
              ) : (
                <>
                  <EditorSection
                    title={t("challengeTextsTitle")}
                    action={
                      <TranslateButton
                        texts={contentTexts({
                          title: titleI18n,
                          description: descriptionI18n,
                          criteria: criteriaI18n,
                        })}
                        onApply={applyTexts}
                      />
                    }
                  >
                    <div className="space-y-(--page-section-gap)">
                      <div className="space-y-2">
                        <MultilingualInput
                          id="challenge-title"
                          label={t("titleLabel")}
                          required
                          value={titleI18n}
                          errorId={titleMissing ? "challenge-title-error" : undefined}
                          onChange={(title) => {
                            setTitleI18n(title);
                            setTitleMissing(false);
                          }}
                        />
                        {titleMissing && (
                          <FieldError id="challenge-title-error">
                            {t("challengeTitleRequired")}
                          </FieldError>
                        )}
                      </div>
                      <MultilingualInput
                        label={t("descriptionLabel")}
                        textarea
                        value={descriptionI18n}
                        onChange={setDescriptionI18n}
                      />
                      <MultilingualInput
                        label={t("publicCriteria")}
                        hint={
                          <InfoHint label={t("publicCriteria")}>{t("hintPublicCriteria")}</InfoHint>
                        }
                        textarea
                        value={criteriaI18n}
                        onChange={setCriteriaI18n}
                      />
                    </div>
                    {notes}
                  </EditorSection>

                  <EditorSection title={t("prizesLabel")} hint={t("hintPrizes")}>
                    <PrizeBuilder value={prizes} onChange={setPrizes} />
                  </EditorSection>
                </>
              )}
            </div>
          )}

          {tab === "judging" && (
            <div>
              <JudgingPanelSection
                title={titleI18n}
                questions={questions}
                onChange={setQuestions}
              />
              <EditorSection title={t("judgingTimingTitle")}>
                <div className="grid gap-(--page-section-gap) sm:grid-cols-2">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1">
                      <p className="type-label">{t("presentationTimePerTeam")}</p>
                      <InfoHint label={t("presentationTimePerTeam")}>
                        {t("hintPresentationTime")}
                      </InfoHint>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm tabular-nums">
                        {t("judgingMinutes", {
                          // 480 s is the queue's default for an unset track (H39).
                          minutes: String((challenge.target_seconds_per_team ?? 480) / 60),
                        })}
                      </span>
                      {canEditTiming && (
                        <TrackTiming iconOnly challengeId={challenge.id} onSaved={onSaved} />
                      )}
                    </div>
                  </div>
                  <FormField
                    control={form.control}
                    name="maxInWaitingArea"
                    render={({ field }) => (
                      <FormItem>
                        <div className="flex items-center gap-1">
                          <FormLabel>{t("waitingRoomCapacity")}</FormLabel>
                          <InfoHint label={t("waitingRoomCapacity")}>
                            {t("hintWaitingCapacity")}
                          </InfoHint>
                        </div>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            value={field.value}
                            onChange={(e) => field.onChange(e.target.value)}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </EditorSection>
            </div>
          )}

          {tab === "queue" && <ChallengeQueueSection challengeId={challenge.id} />}

          {tab === "reviews" && <ChallengeReviewsSection challengeId={challenge.id} />}

          {tab === "winners" && (
            <div>
              <WinnersCard challengeId={challenge.id} />
              {canAdmin && <WinnerPublication challengeId={challenge.id} />}
            </div>
          )}

          {tab === "publish" && (
            <div>
              {canAdmin ? (
                <EditorSection title={t("publicationTitle")} hint={t("hintPublication")}>
                  <div className="space-y-(--page-section-gap)">
                    <PublicationFormFields
                      id="challenge-publication"
                      form={form}
                      scheduled={scheduledPublish}
                      setScheduled={setScheduledPublish}
                    />
                  </div>
                </EditorSection>
              ) : challenge.visibility === "hidden" ? (
                <EditorSection title={t("publicationTitle")}>
                  <RevealNotice challenge={challenge} />
                </EditorSection>
              ) : null}
              {canAdmin && (
                <EditorSection title={t("participationTitle")}>
                  <MandatoryField control={form.control} />
                  <BulkEnrollment challengeId={challenge.id} />
                </EditorSection>
              )}
              <EditorSection
                title={t("historyTabLabel")}
                action={
                  <VersionHistory
                    challengeId={challenge.id}
                    challengeName={textForDisplay(challenge.title, language)}
                    onRestored={onSaved}
                  />
                }
              >
                {null}
              </EditorSection>
            </div>
          )}
        </RecordLayout>
        {!ownsData && (
          <ContextualSaveBar
            dirty={hasUnsavedChanges}
            pending={form.formState.isSubmitting}
            error={saveError}
            onDiscard={resetEdits}
          />
        )}
        <AlertModal
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title={t("deleteChallengeConfirmTitle", {
            name: textForDisplay(challenge.title, language),
          })}
          description={t("deleteChallengeConfirmDesc")}
          cancelLabel={t("cancel")}
          confirmLabel={t("deleteChallenge")}
          destructive
          pending={deleting}
          onConfirm={async () => {
            setDeleting(true);
            try {
              await api.delete(`/api/challenges/${challenge.id}`);
              toast.success(t("challengeDeleted"), { compactTitle: t("deleteChallenge") });
              router.push("/challenges");
            } catch (err) {
              toast.error(apiErrorText(err, t, t("couldNotDeleteChallenge")), t("deleteChallenge"));
            } finally {
              setDeleting(false);
            }
          }}
        />
      </form>
    </Form>
  );
}

const NOTES_MAX = 5000;

/** Never public, so editable after the reveal (H71). */
function NotesField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-2 pt-5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={3}
        aria-invalid={overLimit(value, NOTES_MAX) || undefined}
        aria-describedby={`${id}-count`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <CharacterCount id={`${id}-count`} value={value} max={NOTES_MAX} />
    </div>
  );
}

// H21

interface BulkChallengeResponse {
  total: number;
  added?: number;
  removed?: number;
  alreadyEnrolled?: number;
  alreadySkipped?: number;
}

function BulkEnrollment({ challengeId }: { challengeId: number }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState<"add" | "remove" | null>(null);
  const [confirming, setConfirming] = useState<"add" | "remove" | null>(null);
  const { open: confirmOpen, value: confirmed, key: confirmKey } = useOverlayPresence(confirming);

  async function run(kind: "add" | "remove") {
    setBusy(kind);
    try {
      const result = await api.post<BulkChallengeResponse>(
        `/api/challenges/${challengeId}/repos/bulk-${kind}`,
      );
      toast.success(
        kind === "add"
          ? t("bulkAddResult", { added: result.added ?? 0, total: result.total })
          : t("bulkRemoveResult", { removed: result.removed ?? 0, total: result.total }),
        { compactTitle: t("toastChallengeEntries") },
      );
    } catch (err) {
      toast.error(apiErrorText(err, t, t("bulkActionFailed")), t("toastChallengeEntries"));
    } finally {
      setBusy(null);
      setConfirming(null);
    }
  }

  const confirmingRemove = confirmed === "remove";

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={busy !== null}
          onClick={() => setConfirming("add")}
        >
          {t("bulkAddAllProjects")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy !== null}
          onClick={() => setConfirming("remove")}
        >
          {t("bulkRemoveAllProjects")}
        </Button>
      </div>
      {confirmed && (
        <AlertModal
          key={confirmKey}
          open={confirmOpen}
          onOpenChange={(open) => !open && busy === null && setConfirming(null)}
          title={t(confirmingRemove ? "bulkRemoveQuestion" : "bulkAddQuestion")}
          description={t(confirmingRemove ? "bulkRemoveConfirm" : "bulkAddConfirm")}
          cancelLabel={t("cancel")}
          confirmLabel={t(confirmingRemove ? "bulkRemoveAllProjects" : "bulkAddAllProjects")}
          pending={busy !== null}
          destructive={confirmingRemove}
          onConfirm={() => void run(confirmed)}
        />
      )}
    </>
  );
}

// H46

interface Winner {
  rank: number;
  repoId: number;
  repoName: string;
}

function WinnersCard({ challengeId }: { challengeId: number }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<number | null>(null);

  const {
    data,
    error: loadError,
    loading,
    reload: load,
  } = useServerResource(["challenge", challengeId, "winners"], () =>
    api.get<{ winners: Winner[] }>(`/api/challenges/${challengeId}/winners`),
  );
  const winners = data?.winners ?? [];

  async function addWinner(repoId: number) {
    // Always appends the next free placement; there is no rank field.
    const occupied = new Set(winners.map((winner) => winner.rank));
    let rank = 1;
    while (occupied.has(rank)) rank += 1;
    setBusy(true);
    try {
      await api.put(`/api/challenges/${challengeId}/winners/${rank}`, { repoId });
      toast.success(t("winnerSaved"), { compactTitle: t("toastAddWinner") });
      load();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveWinner")), t("toastAddWinner"));
    } finally {
      setBusy(false);
    }
  }

  async function removeWinner(rank: number) {
    setBusy(true);
    setRemoving(rank);
    try {
      await api.delete(`/api/challenges/${challengeId}/winners/${rank}`);
      toast.success(t("winnerRemoved"), { compactTitle: t("toastRemoveWinner") });
      load();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveWinner")), t("toastRemoveWinner"));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  return (
    <EditorSection title={t("winnersTitle")} description={t("winnersDesc")}>
      {loadError ? (
        <LoadFailure title={t("couldNotLoadWinners")} error={loadError} onRetry={load} />
      ) : loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={2} trailing />
        </SkeletonRegion>
      ) : (
        <div className="space-y-4">
          {winners.length === 0 ? (
            <EmptyState art="trophy" title={t("noWinnersSetTitle")} />
          ) : (
            <RowList>
              {winners.map((winner) => (
                <PageRow
                  key={winner.rank}
                  href={null}
                  leading={
                    <StatusBadge tone="success" icon={<TrophyIcon aria-hidden="true" />}>
                      {t("rankLabel", { rank: winner.rank })}
                    </StatusBadge>
                  }
                  title={winner.repoName}
                  actions={
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => removeWinner(winner.rank)}
                      loading={removing === winner.rank}
                    >
                      <TrashIcon aria-hidden="true" className="size-4" />
                      {t("toastRemoveWinner")}
                      <span className="sr-only">: {winner.repoName}</span>
                    </Button>
                  }
                />
              ))}
            </RowList>
          )}

          <div>
            <Label htmlFor="winner-project-select" className="sr-only">
              {t("winnerProjectSelectLabel")}
            </Label>
            <ProjectPicker
              id="winner-project-select"
              challengeId={challengeId}
              excludeIds={winners.map((winner) => winner.repoId)}
              disabled={busy}
              onChange={(repoId) => void addWinner(repoId)}
            />
          </div>
        </div>
      )}
    </EditorSection>
  );
}

/** H46 */
function useWinnersRelevant(challengeId: number, canAdmin: boolean): boolean {
  const winners = useServerResource(
    ["challenge", challengeId, "winners"],
    () => api.get<{ winners: Winner[] }>(`/api/challenges/${challengeId}/winners`),
    { enabled: !canAdmin },
  );
  const submitted = useServerResource(
    ["challenge", challengeId, "submitted-projects"],
    async (signal) =>
      (await loadStaffProjectPage({ challengeId, limit: 1, offset: 0 }, signal)).counts.submitted,
    { enabled: !canAdmin },
  );
  if (canAdmin) return true;
  return (winners.data?.winners.length ?? 0) > 0 || (submitted.data ?? 0) > 0;
}

/** H45 */
function RevealNotice({ challenge }: { challenge: Challenge }) {
  const { t, language } = useLocale();
  const scheduled = isScheduled(challenge.available_from) && challenge.available_from;
  return (
    <p className="text-sm">
      {scheduled
        ? `${t("dataStatusScheduled")}: ${formatEventDate(scheduled, language, "dateTime")}`
        : t("challengeRevealedByOrganisation")}
    </p>
  );
}
