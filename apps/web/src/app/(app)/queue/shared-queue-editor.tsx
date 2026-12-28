"use client";

import { StackIcon } from "@phosphor-icons/react/dist/csr/Stack";
import { useCallback, useEffect, useRef, useState } from "react";
import { LoadFailure } from "@/components/common/load-failure";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { JudgingFormEditor } from "@/components/forms/judging-form-editor";
import { normalizeQuestions, TryJudgingForm } from "@/components/forms/questionnaire-builder";
import { Alert, AlertAction } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label, RequiredMark } from "@/components/ui/label";
import { useLocale } from "@/lib/i18n";
import type { JudgingForm } from "@/lib/judging-form";
import {
  type MergedPanelPreview,
  mergeQueueGroups,
  previewQueueGroupMerge,
  updateQueueGroup,
} from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";

const EMPTY_FORM: JudgingForm = { questions: [], scoring: "each_judge" };

const selectionKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join(",");

/** H46: after the merged form is edited, changing challenges asks before rebuilding it. */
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
  const [form, setForm] = useState<JudgingForm>(EMPTY_FORM);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const nameMissing = checked && !name.trim();
  const request = useRef(0);

  const key = selectionKey(picked);
  const enough = picked.length >= 2;
  const edited =
    preview !== null &&
    (form.questions !== preview.value.questions || form.scoring !== preview.value.scoring);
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
        setForm({ questions: value.questions, scoring: value.scoring });
      } catch (err) {
        if (current === request.current) setPreviewError(err);
      } finally {
        if (current === request.current) setLoadingPreview(false);
      }
    },
    [enterprise.id],
  );

  useEffect(() => {
    if (!open || !enough) return;
    if (preview?.key === key) {
      request.current += 1;
      setPreviewError(null);
      setLoadingPreview(false);
      return;
    }
    if (edited) return;
    void loadPreview(key.split(",").map(Number));
  }, [open, enough, edited, preview?.key, key, loadPreview]);

  async function create() {
    setChecked(true);
    if (!name.trim()) {
      document.getElementById(`queue-name-${enterprise.id}`)?.focus();
      return;
    }
    if (!enough || !preview || outdated) return;
    setBusy(true);
    try {
      const merged = await mergeQueueGroups(enterprise.id, {
        challengeIds: picked,
        displayName: name.trim(),
      });
      const criteria = normalizeQuestions(form.questions);
      const change = {
        ...(JSON.stringify(criteria) !== JSON.stringify(preview.value.questions) && { criteria }),
        ...(form.scoring !== preview.value.scoring && { scoring: form.scoring }),
      };
      if (Object.keys(change).length > 0) await updateQueueGroup(merged.id, change);
      toast.success(t("sharedQueueCreated"), { compactTitle: t("toastShareQueue") });
      await onCreated();
      onClose();
    } catch (err) {
      showErrorToast(err, t("couldNotSaveQueue"), { compactTitle: t("toastSaveQueue") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SidePanelEditor
      size="expanded"
      open={open}
      pending={busy}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      icon={StackIcon}
      title={t("addSharedQueue")}
      footer={
        <SubmitButton pending={busy} disabled={loadingPreview} onClick={() => void create()}>
          {t("addSharedQueue")}
        </SubmitButton>
      }
    >
      <div className="space-y-(--space-within-section)">
        <div className="space-y-2">
          <Label htmlFor={`queue-name-${enterprise.id}`} required>
            {t("queueName")}
          </Label>
          <Input
            id={`queue-name-${enterprise.id}`}
            aria-required
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={nameMissing}
            aria-describedby={nameMissing ? `queue-name-${enterprise.id}-error` : undefined}
          />
          {nameMissing && (
            <FieldError id={`queue-name-${enterprise.id}-error`}>{t("nameRequired")}</FieldError>
          )}
        </div>
        <fieldset className="space-y-2">
          <legend className="type-label">
            {t("challengesInThisQueue")}
            <RequiredMark />
          </legend>
          <Hint>{t("sharedQueueChallengeDescription")}</Hint>
          <ul className="divide-y border-y">
            {challenges.map((challenge) => (
              <li key={challenge.id} className="flex items-center gap-3 py-2.5">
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
          {checked && !enough && <FieldError>{t("sharedQueueNeedsChallenges")}</FieldError>}
        </fieldset>
        {enough && (
          <section className="space-y-3" aria-labelledby={`merged-form-${enterprise.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={`merged-form-${enterprise.id}`} className="type-section-title">
                {t("mergedJudgingForm")}
              </h3>
              {form.questions.length > 0 && form.scoring !== "none" && (
                <TryJudgingForm title={name} questions={form.questions} />
              )}
            </div>
            {outdated && edited && (
              <Alert
                variant="warning"
                role="status"
                action={
                  <AlertAction loading={loadingPreview} onClick={() => void loadPreview(picked)}>
                    {t("sharedQueueRebuildForm")}
                  </AlertAction>
                }
              >
                {t("sharedQueueFormOutdated")}
              </Alert>
            )}
            {previewError ? (
              <LoadFailure
                title={t("couldNotLoadQueues")}
                error={previewError}
                onRetry={() => loadPreview(picked)}
              />
            ) : !preview ? (
              <SkeletonRegion>
                <SkeletonRows rows={3} />
              </SkeletonRegion>
            ) : (
              <JudgingFormEditor value={form} onChange={setForm} disabled={busy} />
            )}
          </section>
        )}
      </div>
    </SidePanelEditor>
  );
}
