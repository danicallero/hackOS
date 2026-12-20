"use client";

import type { I18nText, Question } from "@hackos/shared/questions";
import { zodResolver } from "@hookform/resolvers/zod";
import { InfoIcon } from "@phosphor-icons/react/dist/csr/Info";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { TrophyIcon } from "@phosphor-icons/react/dist/csr/Trophy";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { InfoHint } from "@/components/common/info-hint";
import { PublicationFormFields } from "@/components/common/publication-form-fields";
import {
  MultilingualInput,
  normalizePrizes,
  normalizeQuestions,
  PrizeBuilder,
} from "@/components/common/questionnaire-builder";
import { SaveStatus } from "@/components/common/save-status";
import { Spinner } from "@/components/common/spinner";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { TabBar } from "@/components/common/tab-bar";
import { ProjectPicker } from "@/components/projects/project-picker";
import { TrackTiming } from "@/components/projects/track-timing";
import {
  asPrizes as asChallengePrizes,
  ChallengeContent,
} from "@/components/public/challenge-view";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import {
  asI18n,
  type Challenge,
  i18nWithEnglishFallback,
  isScheduled,
  type Prize,
  textForDisplay,
} from "@/lib/challenges";
import { formatEventDate, fromDatetimeLocal, toDatetimeLocal } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { loadStaffProjectPage } from "@/lib/native-projects";
import { toast } from "@/lib/toast";
import { useUrlTab } from "@/lib/url-tab";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { cn } from "@/lib/utils";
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
const CHALLENGE_BODY = "mx-auto w-full max-w-(--page-width-reading) space-y-6";
const CHALLENGE_TABS = ["content", "judging", "queue", "reviews", "winners", "publish"] as const;
/** Links to the tabs this editor used to have. */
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
}: {
  challenge: Challenge;
  /** Its queue and reviews, for whoever may read them (queue admins, the company, H40, H46). */
  showJudgingRecord: boolean;
  /** The page hero; the preview action reads the unsaved values held here. */
  renderHeader: (preview: React.ReactNode) => React.ReactNode;
  canAdmin: boolean;
  canEditTiming: boolean;
  onSaved: () => void | Promise<void>;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const { tab: requestedTab, setTab } = useUrlTab({
    values: CHALLENGE_TABS,
    defaultValue: "content",
    aliases: CHALLENGE_TAB_ALIASES,
  });
  const showWinners = useWinnersRelevant(challenge.id, canAdmin);
  const hiddenTab =
    (requestedTab === "winners" && !showWinners) ||
    ((requestedTab === "queue" || requestedTab === "reviews") && !showJudgingRecord);
  const tab = hiddenTab ? "content" : requestedTab;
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
  const [saveError, setSaveError] = useState(false);
  const [scheduledPublish, setScheduledPublish] = useState(
    challenge.visibility === "hidden" && Boolean(challenge.available_from),
  );
  const { reset } = form;
  const _visibility = form.watch("visibility");

  // Resync local edit state from the freshly reloaded challenge after a save.
  useEffect(() => {
    reset(toFormValues(challenge));
    setScheduledPublish(challenge.visibility === "hidden" && Boolean(challenge.available_from));
    setSaveError(false);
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

  async function onSubmit(values: EditValues) {
    const canEditGeneral = canAdmin || challenge.visibility !== "visible";
    const title = titleI18n.en.trim();
    if (!title) {
      toast.error(t("englishTitleRequired"), t("toastSaveChallenge"));
      return;
    }
    const descriptionEn = descriptionI18n.en.trim();
    const criteriaEn = criteriaI18n.en.trim();
    try {
      setSaveError(false);
      const originalQuestions = asQuestions(challenge.judging_panel_criteria);
      const questionsChanged = JSON.stringify(questions) !== JSON.stringify(originalQuestions);
      await api.patch<Challenge>(`/api/challenges/${challenge.id}`, {
        ...(canEditGeneral
          ? {
              title,
              titleI18n: i18nWithEnglishFallback(titleI18n),
              description: descriptionEn,
              descriptionI18n: Object.values(descriptionI18n).some((text) => text.trim())
                ? i18nWithEnglishFallback(descriptionI18n)
                : null,
              criteria: criteriaEn || null,
              criteriaI18n: Object.values(criteriaI18n).some((text) => text.trim())
                ? i18nWithEnglishFallback(criteriaI18n)
                : null,
              prizes: normalizePrizes(prizes),
            }
          : {}),
        observations,
        // Only send judgingPanelCriteria when it actually changed — the API
        // rejects any patch that touches it once judging has started (H44),
        // and this field is otherwise always present since Content/Judging
        // share one form (issue #423).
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
      setSaveError(true);
      toast.error(errorText(err, t, t("checkBuilderFields")), t("toastSaveChallenge"));
    }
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

  return (
    <Form {...form}>
      {renderHeader(preview)}
      <form onSubmit={form.handleSubmit(onSubmit)} className={CHALLENGE_BODY}>
        <Tabs value={tab} onValueChange={setTab}>
          <TabBar aria-label={t("challengeSections")}>
            <TabsTrigger value="content" className="gap-2">
              {t("contentTabLabel")}
              {dirtyTabs.content && (
                <span className="size-1.5 shrink-0 rounded-full bg-primary">
                  <span className="sr-only">{t("unsavedChanges")}</span>
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="judging" className="gap-2">
              {t("judgingTabLabel")}
              {dirtyTabs.judging && (
                <span className="size-1.5 shrink-0 rounded-full bg-primary">
                  <span className="sr-only">{t("unsavedChanges")}</span>
                </span>
              )}
            </TabsTrigger>
            {showJudgingRecord && (
              <>
                <TabsTrigger value="queue">{t("challengeQueueTab")}</TabsTrigger>
                <TabsTrigger value="reviews">{t("navReviews")}</TabsTrigger>
              </>
            )}
            {showWinners && <TabsTrigger value="winners">{t("winnersTabLabel")}</TabsTrigger>}
            <TabsTrigger value="publish" className="gap-2">
              {t("publishTabLabel")}
              {dirtyTabs.publish && (
                <span className="size-1.5 shrink-0 rounded-full bg-primary">
                  <span className="sr-only">{t("unsavedChanges")}</span>
                </span>
              )}
            </TabsTrigger>
          </TabBar>

          <TabsContent value="content" className="pt-2">
            {generalDisabled ? (
              <div className="space-y-8 py-6">
                <Alert>
                  <InfoIcon aria-hidden="true" />
                  <AlertDescription>{t("publicContentFrozenDesc")}</AlertDescription>
                </Alert>
                <ChallengeContent
                  description={textForDisplay(descriptionI18n, language)}
                  criteria={textForDisplay(criteriaI18n, language)}
                  prizes={asChallengePrizes(prizes)}
                />
                {notes}
              </div>
            ) : (
              <>
                <EditorSection title={t("challengeTextsTitle")}>
                  <div className="space-y-5">
                    <MultilingualInput
                      label={t("titleLabel")}
                      value={titleI18n}
                      onChange={setTitleI18n}
                    />
                    <MultilingualInput
                      label={t("descriptionLabel")}
                      optional
                      textarea
                      value={descriptionI18n}
                      onChange={setDescriptionI18n}
                    />
                    <MultilingualInput
                      label={t("publicCriteria")}
                      hint={
                        <InfoHint label={t("publicCriteria")}>{t("hintPublicCriteria")}</InfoHint>
                      }
                      optional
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
          </TabsContent>

          <TabsContent value="judging" className="pt-2">
            <JudgingPanelSection title={titleI18n} questions={questions} onChange={setQuestions} />
            <EditorSection title={t("judgingTimingTitle")}>
              <div className="grid gap-5 sm:grid-cols-2">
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
                        // 8 minutes is the queue's default for an unset track (H39).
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
          </TabsContent>

          {showJudgingRecord && (
            <>
              <TabsContent value="queue" className="pt-2">
                <ChallengeQueueSection challengeId={challenge.id} />
              </TabsContent>
              <TabsContent value="reviews" className="pt-2">
                <ChallengeReviewsSection challengeId={challenge.id} />
              </TabsContent>
            </>
          )}

          <TabsContent value="winners" className="pt-2">
            <WinnersCard challengeId={challenge.id} />
            {canAdmin && <WinnerPublication challengeId={challenge.id} />}
          </TabsContent>

          <TabsContent value="publish" className="pt-2">
            {canAdmin ? (
              <EditorSection title={t("publicationTitle")} hint={t("hintPublication")}>
                <div className="space-y-5">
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
            {canAdmin && (
              <EditorSection title={t("dangerZoneTitle")}>
                <div className="flex items-center justify-between gap-4">
                  <p className="text-muted-foreground text-sm">{t("deleteChallengeDesc")}</p>
                  <AlertModal
                    title={t("deleteChallengeConfirmTitle")}
                    description={t("deleteChallengeConfirmDesc")}
                    cancelLabel={t("cancel")}
                    confirmLabel={t("deleteChallenge")}
                    destructive
                    pending={deleting}
                    trigger={
                      <Button variant="destructive" disabled={deleting}>
                        {t("deleteChallenge")}
                      </Button>
                    }
                    onConfirm={async () => {
                      setDeleting(true);
                      try {
                        await api.delete(`/api/challenges/${challenge.id}`);
                        toast.success(t("challengeDeleted"), {
                          compactTitle: t("deleteChallenge"),
                        });
                        router.push("/challenges");
                      } catch (err) {
                        toast.error(
                          apiErrorText(err, t, t("couldNotDeleteChallenge")),
                          t("deleteChallenge"),
                        );
                      } finally {
                        setDeleting(false);
                      }
                    }}
                  />
                </div>
              </EditorSection>
            )}
          </TabsContent>
        </Tabs>

        {/* Winners owns its data; the form's save owner serves the other tabs. */}
        <div
          className={cn(
            "form-action-footer flex flex-wrap items-center justify-end gap-3",
            // Winners, queue and reviews own their data; the form saves the rest.
            (tab === "winners" || tab === "queue" || tab === "reviews") && "hidden",
          )}
        >
          <SaveStatus
            showIcon={!form.formState.isSubmitting}
            state={
              form.formState.isSubmitting
                ? "saving"
                : saveError && !hasUnsavedChanges
                  ? "error"
                  : hasUnsavedChanges
                    ? "unsaved"
                    : "saved"
            }
            className="mr-auto"
          />
          <SubmitButton pending={form.formState.isSubmitting} disabled={!hasUnsavedChanges}>
            {t("saveChanges")}
          </SubmitButton>
        </div>
      </form>
    </Form>
  );
}

/** Notes to the organisation stay editable after the reveal: they are never public (H71). */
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
        maxLength={5000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

// ── H21: bulk enroll/withdraw every project on this challenge (admin-only) ──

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
          title={t("bulkEnrollmentTitle")}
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

// ── H46: internal winner ranking (admin / owning sponsor only) ─────────────
// Reaching this page at all means GET /api/challenges/:id already passed the
// same admin-or-owning-sponsor check the winners endpoints enforce, so no
// extra capability gate is needed here — only the caller who could edit this
// challenge ever sees this tab rendered with real data.

interface Winner {
  rank: number;
  repoId: number;
  repoName: string;
}

function WinnersCard({ challengeId }: { challengeId: number }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);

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
    // Selecting a team always appends the next placement. Reordering a winner
    // is not a separate task from choosing one, so there is no unexplained
    // rank field to fill in.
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
    try {
      await api.delete(`/api/challenges/${challengeId}/winners/${rank}`);
      toast.success(t("winnerRemoved"), { compactTitle: t("toastRemoveWinner") });
      load();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveWinner")), t("toastRemoveWinner"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorSection title={t("winnersTitle")} description={t("winnersDesc")}>
      {loadError ? (
        <ContextualError
          message={apiErrorText(loadError, t, t("couldNotLoadWinners"))}
          onRetry={load}
        />
      ) : loading ? (
        <Spinner className="size-5" />
      ) : (
        <div className="space-y-4">
          {winners.length === 0 ? (
            <EmptyState title={t("noWinnersSetTitle")} />
          ) : (
            <ul className="divide-border divide-y">
              {winners.map((winner) => (
                <li key={winner.rank} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-3">
                    <StatusBadge tone="success" icon={<TrophyIcon aria-hidden="true" />}>
                      {t("rankLabel", { rank: winner.rank })}
                    </StatusBadge>
                    <span className="font-medium">{winner.repoName}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => removeWinner(winner.rank)}
                    loading={busy}
                  >
                    <TrashIcon aria-hidden="true" className="size-4" />
                    {t("remove")}
                  </Button>
                </li>
              ))}
            </ul>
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
              onSelect={(repoId) => void addWinner(repoId)}
            />
          </div>
        </div>
      )}
    </EditorSection>
  );
}

/**
 * Winners concern a representative once there is something to award: a winner
 * already set or a project submitted to the challenge (H46). Staff always see them.
 */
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

/**
 * H45: the organisation reveals challenges; a representative reads when, not a
 * form they cannot use. The hero already shows the state.
 */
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
