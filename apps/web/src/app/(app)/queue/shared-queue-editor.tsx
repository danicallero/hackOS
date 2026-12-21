"use client";

import type { Question } from "@hackos/shared/questions";
import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { useCallback, useEffect, useRef, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import {
  JudgingPanelBuilder,
  normalizeQuestions,
  TryJudgingForm,
} from "@/components/common/questionnaire-builder";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  type MergedPanelPreview,
  mergeQueueGroups,
  previewQueueGroupMerge,
  updateQueueGroup,
} from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";

const selectionKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join(",");

/**
 * H46: one panel creates a shared queue. The merged judging form follows the
 * chosen challenges until it is edited; after that a change of challenges asks
 * to rebuild it rather than discarding the edits.
 */
export function SharedQueueEditor({
  open,
  enterprise,
  challenges,
  onClose,
  onCreated,
}: {
  open: boolean;
  enterprise: { id: number; name: string };
  challenges: Array<{ id: number; title: string }>;
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [name, setName] = useState(() =>
    t("sharedQueueDefaultName", { enterprise: enterprise.name }),
  );
  const [picked, setPicked] = useState(() => challenges.map((challenge) => challenge.id));
  const [preview, setPreview] = useState<{ key: string; value: MergedPanelPreview } | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  const key = selectionKey(picked);
  const enough = picked.length >= 2;
  const edited = preview !== null && questions !== preview.value.questions;
  const outdated = preview !== null && preview.key !== key;

  const loadPreview = useCallback(
    async (ids: number[]) => {
      const current = ++request.current;
      setLoadingPreview(true);
      setPreviewError(null);
      try {
        const value = await previewQueueGroupMerge(enterprise.id, ids);
        if (current !== request.current) return;
        setPreview({ key: selectionKey(ids), value });
        setQuestions(value.questions);
      } catch (err) {
        if (current === request.current) setPreviewError(err);
      } finally {
        if (current === request.current) setLoadingPreview(false);
      }
    },
    [enterprise.id],
  );

  useEffect(() => {
    if (!open || !enough || edited || preview?.key === key) return;
    void loadPreview(key.split(",").map(Number));
  }, [open, enough, edited, preview?.key, key, loadPreview]);

  function close() {
    if (!busy) onClose();
  }

  async function create() {
    if (!preview || outdated) return;
    setBusy(true);
    try {
      const merged = await mergeQueueGroups(enterprise.id, {
        challengeIds: picked,
        displayName: name.trim(),
      });
      const normalized = normalizeQuestions(questions);
      if (JSON.stringify(normalized) !== JSON.stringify(preview.value.questions)) {
        await updateQueueGroup(merged.id, { criteria: normalized });
      }
      toast.success(t("sharedQueueCreated"), { compactTitle: t("toastShareQueue") });
      await onCreated();
      onClose();
    } catch (err) {
      showErrorToast(err, t("couldNotSaveQueue"), { compactTitle: t("toastSaveQueue") });
    } finally {
      setBusy(false);
    }
  }

  const transient =
    !(previewError instanceof ApiError) ||
    previewError.status >= 500 ||
    previewError.status === 429;

  return (
    <SidePanelEditor
      size="expanded"
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      icon={StackIcon}
      title={t("addSharedQueue")}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={close}>
            {t("cancel")}
          </Button>
          <SubmitButton
            pending={busy}
            disabled={!enough || !name.trim() || !preview || outdated || loadingPreview}
            onClick={() => void create()}
          >
            {t("createSharedQueue")}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-(--page-section-gap)">
        <div className="space-y-2">
          <Label htmlFor={`queue-name-${enterprise.id}`}>{t("queueName")}</Label>
          <Input
            id={`queue-name-${enterprise.id}`}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="type-label">{t("challengesInThisQueue")}</legend>
          <p className="text-muted-foreground text-sm">{t("sharedQueueChallengeDescription")}</p>
          <ul className="divide-border divide-y rounded-control border">
            {challenges.map((challenge) => (
              <li key={challenge.id} className="flex items-center gap-3 px-3 py-2.5">
                <Checkbox
                  id={`queue-challenge-${challenge.id}`}
                  checked={picked.includes(challenge.id)}
                  disabled={busy}
                  onCheckedChange={(on) =>
                    setPicked((current) =>
                      on ? [...current, challenge.id] : current.filter((id) => id !== challenge.id),
                    )
                  }
                />
                <Label
                  htmlFor={`queue-challenge-${challenge.id}`}
                  className="min-w-0 flex-1 truncate font-normal"
                >
                  {challenge.title}
                </Label>
              </li>
            ))}
          </ul>
        </fieldset>
        {enough && (
          <section className="space-y-3" aria-labelledby={`merged-form-${enterprise.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={`merged-form-${enterprise.id}`} className="type-section-title">
                {t("mergedJudgingForm")}
              </h3>
              <TryJudgingForm title={name} questions={questions} />
            </div>
            <p className="text-muted-foreground text-sm text-pretty">
              {t("sharedQueueReviewDescription")}
            </p>
            {outdated && edited && (
              <Alert variant="warning" role="status">
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                  <span>{t("sharedQueueFormOutdated")}</span>
                  <Button
                    variant="outline"
                    loading={loadingPreview}
                    onClick={() => void loadPreview(picked)}
                  >
                    {t("sharedQueueRebuildForm")}
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            {previewError ? (
              <ContextualError
                message={apiErrorText(previewError, t, t("couldNotSaveQueue"))}
                onRetry={transient ? () => void loadPreview(picked) : undefined}
              />
            ) : !preview ? (
              <SkeletonRegion>
                <SkeletonRows rows={3} />
              </SkeletonRegion>
            ) : (
              <>
                <JudgingPanelBuilder value={questions} onChange={setQuestions} disabled={busy} />
                {preview.value.renamedKeys.length > 0 && (
                  <ul className="text-muted-foreground space-y-1 text-xs">
                    {preview.value.renamedKeys.map((renamed) => (
                      <li key={`${renamed.from}-${renamed.to}`}>
                        {t("questionKeyRenamed", { key: renamed.to })}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </SidePanelEditor>
  );
}
