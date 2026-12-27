"use client";

import type { I18nText, Question } from "@hackos/shared/questions";
import { MinusIcon } from "@phosphor-icons/react/dist/csr/Minus";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { PageRow, RowList } from "@/components/common/page-section";
import { RecordLayout } from "@/components/common/record-layout";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { TranslateButton } from "@/components/common/translation-review";
import { UnderlineNav } from "@/components/common/underline-nav";
import {
  normalizePrizes,
  normalizeQuestions,
  PrizeBuilder,
} from "@/components/forms/questionnaire-builder";
import { ProjectPicker } from "@/components/projects/project-picker";
import {
  asPrizes as asChallengePrizes,
  ChallengeContent,
} from "@/components/public/challenge-view";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSaveError } from "@/hooks/use-save-error";
import { useServerResource } from "@/hooks/use-server-resource";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText, errorText } from "@/lib/api-error-text";
import { hasI18nText } from "@/lib/application-field-serialize";
import { asI18n, type Challenge, type Prize, textForDisplay, trimmedI18n } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import type { JudgingForm } from "@/lib/judging-form";
import { loadStaffProjectPage } from "@/lib/native-projects";
import { toast } from "@/lib/toast";
import { applyReviewedTexts, type ReviewedText, reviewTextsOf } from "@/lib/translations";
import { useUrlTab } from "@/lib/url-tab";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { EditorSection } from "../editor-section";
import { JudgingPanelSection } from "../judging-panel-section";
import { ChallengeQueueSection, ChallengeReviewsSection } from "./challenge-judging-record";
import { ChallengePreview } from "./challenge-preview";
import { ChallengeProperties } from "./challenge-properties";
import { VersionHistory } from "./version-history";
import { WinnerPublication } from "./winner-publication";

const CHALLENGE_TABS = ["content", "judging", "queue", "reviews", "winners"] as const;
const CHALLENGE_TAB_ALIASES = {
  prizes: "content",
  history: "content",
  publish: "content",
} as const;

/** An untouched field follows the record, so saving a property keeps what is typed elsewhere. */
function useDraft<T>(saved: T) {
  const [edit, setEdit] = useState<T | null>(null);
  return {
    value: edit ?? saved,
    set: setEdit,
    reset: () => setEdit(null),
    dirty: edit !== null && JSON.stringify(edit) !== JSON.stringify(saved),
  };
}

function useChallengeDrafts(challenge: Challenge) {
  const saved = useMemo(
    () => ({
      description: asI18n(
        challenge.description_i18n ?? challenge.description,
        textForDisplay(challenge.description),
      ),
      criteria: asI18n(
        challenge.criteria_i18n ?? challenge.criteria,
        textForDisplay(challenge.criteria),
      ),
      prizes: asPrizes(challenge.prizes),
      form: {
        questions: asQuestions(challenge.judging_panel_criteria),
        scoring: challenge.scoring,
      },
    }),
    [challenge],
  );
  return {
    description: useDraft<I18nText>(saved.description),
    criteria: useDraft<I18nText>(saved.criteria),
    prizes: useDraft(saved.prizes),
    form: useDraft<JudgingForm>(saved.form),
    observations: useDraft(challenge.observations ?? ""),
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
  canOpenQueue,
  showJudgingRecord,
  onSaved,
  renderHeader,
}: {
  challenge: Challenge;
  /** H40, H46 */
  showJudgingRecord: boolean;
  /** `preview` reads the unsaved values held here. */
  renderHeader: (actions: {
    preview: React.ReactNode;
    menuItems: React.ReactNode;
  }) => React.ReactNode;
  canAdmin: boolean;
  canOpenQueue: boolean;
  onSaved: () => void | Promise<void>;
}) {
  const { t, language } = useLocale();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [enrolling, setEnrolling] = useState<"add" | "remove" | null>(null);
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
  const drafts = useChallengeDrafts(challenge);
  const { description, criteria, prizes, form, observations } = drafts;
  const questionsChanged =
    JSON.stringify(form.value.questions) !== JSON.stringify(challenge.judging_panel_criteria ?? []);
  const offerTranslations = useOfferTranslations();
  const [saving, setSaving] = useState(false);
  const { saveError, failSave, clearSaveError } = useSaveError(
    JSON.stringify(Object.values(drafts).map((draft) => draft.value)),
  );
  const discard = () => {
    for (const draft of Object.values(drafts)) draft.reset();
  };

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (overLimit(observations.value, NOTES_MAX)) {
      failSave(t("challengeNotesTooLong"));
      return;
    }
    clearSaveError();
    setSaving(true);
    try {
      const saved = await api.patch<Challenge>(`/api/challenges/${challenge.id}`, {
        ...(description.dirty &&
          (hasI18nText(description.value)
            ? { descriptionI18n: trimmedI18n(description.value) }
            : { description: "", descriptionI18n: null })),
        ...(criteria.dirty &&
          (hasI18nText(criteria.value)
            ? { criteriaI18n: trimmedI18n(criteria.value) }
            : { criteria: null, criteriaI18n: null })),
        ...(prizes.dirty && { prizes: normalizePrizes(prizes.value) }),
        ...(observations.dirty && { observations: observations.value }),
        // Once judging has started the API only takes other weights (H44, #423).
        ...(questionsChanged && {
          judgingPanelCriteria: normalizeQuestions(form.value.questions),
        }),
        ...(form.value.scoring !== challenge.scoring && {
          scoring: form.value.scoring,
        }),
      });
      await onSaved();
      discard();
      toast.success(t("challengeUpdated"), {
        compactTitle: t("toastSaveChallenge"),
      });
      offerTranslations({
        type: "challenge",
        id: challenge.id,
        // Only what was saved: judging freezes the panel, and one frozen text blocks the approval.
        content: {
          ...(description.dirty && { description: saved.description_i18n }),
          ...(criteria.dirty && { criteria: saved.criteria_i18n }),
          ...(questionsChanged &&
            !challenge.evaluation_started && {
              judging: saved.judging_panel_criteria,
            }),
        },
        onApproved: () => void onSaved(),
      });
    } catch (err) {
      failSave(errorText(err, t, t("checkBuilderFields")));
    } finally {
      setSaving(false);
    }
  }

  const contentTexts = (content: object) => reviewTextsOf(content, t);
  function applyTexts(approved: ReviewedText[]) {
    const next = applyReviewedTexts(
      { description: description.value, criteria: criteria.value },
      approved,
    );
    description.set(next.description);
    criteria.set(next.criteria);
  }

  const generalDisabled = !canAdmin && challenge.visibility === "visible";
  const title = asI18n(challenge.title_i18n ?? challenge.title, textForDisplay(challenge.title));
  const dirtyTabs = {
    content: description.dirty || criteria.dirty || prizes.dirty || observations.dirty,
    judging: form.dirty,
  };
  useUnsavedChangesGuard(dirtyTabs.content || dirtyTabs.judging);

  const notes = (
    <NotesField
      id="challenge-observations"
      label={t("challengeObservations")}
      value={observations.value}
      onChange={observations.set}
    />
  );

  const preview = challenge.enterprise && (
    <ChallengePreview
      enterprise={challenge.enterprise}
      title={title}
      description={description.value}
      criteria={criteria.value}
      prizes={normalizePrizes(prizes.value) ?? []}
    />
  );

  const views = (
    <UnderlineNav
      label={t("challengeSections")}
      items={[
        {
          value: "content" as const,
          label: t("contentTabLabel"),
          unsaved: dirtyTabs.content,
        },
        {
          value: "judging" as const,
          label: t("judgingTabLabel"),
          unsaved: dirtyTabs.judging,
        },
        ...(showJudgingRecord
          ? [
              { value: "queue" as const, label: t("challengeQueueTab") },
              { value: "reviews" as const, label: t("navReviews") },
            ]
          : []),
        ...(showWinners ? [{ value: "winners" as const, label: t("winnersTabLabel") }] : []),
      ].map(({ value, ...item }) => ({
        ...item,
        href: hrefFor(value),
        current: tab === value,
      }))}
    />
  );

  const menuItems = canAdmin && (
    <>
      <DropdownMenuItem onSelect={() => setEnrolling("add")}>
        <PlusIcon aria-hidden="true" />
        {t("bulkAddAllProjects")}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={() => setEnrolling("remove")}>
        <MinusIcon aria-hidden="true" />
        {t("bulkRemoveAllProjects")}
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => setDeleteOpen(true)}>
        <TrashIcon aria-hidden="true" />
        {t("deleteChallenge")}
      </DropdownMenuItem>
    </>
  );
  const history = (
    <VersionHistory
      challengeId={challenge.id}
      challengeName={textForDisplay(challenge.title, language)}
      onRestored={async () => {
        await onSaved();
        discard();
      }}
    />
  );

  return (
    <>
      <RecordLayout
        wide
        header={renderHeader({ preview, menuItems })}
        views={views}
        aside={
          <ChallengeProperties
            challenge={challenge}
            canAdmin={canAdmin}
            canOpenQueue={canOpenQueue}
            onSaved={onSaved}
          />
        }
      >
        <form
          noValidate
          className="space-y-(--page-section-gap)"
          onSubmit={(event) => void onSubmit(event)}
        >
          {tab === "content" && (
            <div className="space-y-(--page-section-gap)">
              {generalDisabled ? (
                <div className="space-y-(--space-within-section)">
                  <div className="flex items-start gap-3">
                    <Alert className="min-w-0 flex-1">{t("publicContentFrozenDesc")}</Alert>
                    {history}
                  </div>
                  <ChallengeContent
                    description={textForDisplay(description.value, language)}
                    criteria={textForDisplay(criteria.value, language)}
                    prizes={asChallengePrizes(prizes.value)}
                  />
                  {notes}
                </div>
              ) : (
                <>
                  <EditorSection
                    title={t("challengeTextsTitle")}
                    action={
                      <>
                        <TranslateButton
                          texts={contentTexts({
                            description: description.value,
                            criteria: criteria.value,
                          })}
                          onApply={applyTexts}
                        />
                        {history}
                      </>
                    }
                  >
                    <div className="space-y-(--space-within-section)">
                      <MultilingualInput
                        label={t("descriptionLabel")}
                        textarea
                        value={description.value}
                        onChange={description.set}
                      />
                      <MultilingualInput
                        label={t("publicCriteria")}
                        textarea
                        value={criteria.value}
                        onChange={criteria.set}
                      />
                    </div>
                    {notes}
                  </EditorSection>

                  <EditorSection title={t("prizesLabel")}>
                    <PrizeBuilder value={prizes.value} onChange={prizes.set} />
                  </EditorSection>
                </>
              )}
            </div>
          )}

          {tab === "judging" && (
            <JudgingPanelSection
              title={title}
              form={form.value}
              started={challenge.evaluation_started === true}
              onChange={form.set}
            />
          )}

          {tab === "queue" && <ChallengeQueueSection challengeId={challenge.id} />}

          {tab === "reviews" && <ChallengeReviewsSection challengeId={challenge.id} />}

          {tab === "winners" && (
            <div className="space-y-(--page-section-gap)">
              <WinnersCard challengeId={challenge.id} />
              {canAdmin && <WinnerPublication challengeId={challenge.id} />}
            </div>
          )}

          {!ownsData && (
            <ContextualSaveBar
              dirty={dirtyTabs.content || dirtyTabs.judging}
              pending={saving}
              error={saveError}
              onDiscard={discard}
            />
          )}
        </form>
      </RecordLayout>
      <BulkEnrollment
        challengeId={challenge.id}
        confirming={enrolling}
        onClose={() => setEnrolling(null)}
      />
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
            toast.success(t("challengeDeleted"), {
              compactTitle: t("deleteChallenge"),
            });
            router.push("/challenges");
          } catch (err) {
            toast.error(apiErrorText(err, t, t("couldNotDeleteChallenge")), t("deleteChallenge"));
          } finally {
            setDeleting(false);
          }
        }}
      />
    </>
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

function BulkEnrollment({
  challengeId,
  confirming,
  onClose,
}: {
  challengeId: number;
  confirming: "add" | "remove" | null;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const { open: confirmOpen, value: confirmed, key: confirmKey } = useOverlayPresence(confirming);

  async function run(kind: "add" | "remove") {
    setBusy(true);
    try {
      const result = await api.post<BulkChallengeResponse>(
        `/api/challenges/${challengeId}/repos/bulk-${kind}`,
      );
      toast.success(
        kind === "add"
          ? t("bulkAddResult", {
              added: result.added ?? 0,
              total: result.total,
            })
          : t("bulkRemoveResult", {
              removed: result.removed ?? 0,
              total: result.total,
            }),
        { compactTitle: t("toastChallengeEntries") },
      );
    } catch (err) {
      toast.error(apiErrorText(err, t, t("bulkActionFailed")), t("toastChallengeEntries"));
    } finally {
      setBusy(false);
      onClose();
    }
  }

  const confirmingRemove = confirmed === "remove";

  if (!confirmed) return null;
  return (
    <AlertModal
      key={confirmKey}
      open={confirmOpen}
      onOpenChange={(open) => !open && !busy && onClose()}
      title={t(confirmingRemove ? "bulkRemoveQuestion" : "bulkAddQuestion")}
      description={confirmingRemove ? t("bulkRemoveConfirm") : undefined}
      cancelLabel={t("cancel")}
      confirmLabel={t(confirmingRemove ? "bulkRemoveAllProjects" : "bulkAddAllProjects")}
      pending={busy}
      destructive={confirmingRemove}
      onConfirm={() => void run(confirmed)}
    />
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
      await api.put(`/api/challenges/${challengeId}/winners/${rank}`, {
        repoId,
      });
      toast.success(t("winnerSaved"), { compactTitle: t("toastAddWinner") });
      void load();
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
      toast.success(t("winnerRemoved"), {
        compactTitle: t("toastRemoveWinner"),
      });
      void load();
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
                  leading={<span className="text-sm">{t("rankLabel", { rank: winner.rank })}</span>}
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
