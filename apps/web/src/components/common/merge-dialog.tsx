"use client";

import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useId, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { apiErrorText } from "@/lib/api-error-text";
import { type Translate, useLocale } from "@/lib/i18n";
import type { DuplicateReview, MergeRequest, MergeValue } from "@/lib/library-merge";

/** `moveLabel` of the libraries whose usage is answers. */
export function answersMoveLabel(
  t: Translate,
  sources: readonly MergeValue[],
  target: MergeValue,
): string {
  const count = sources.reduce((sum, source) => sum + source.usage, 0);
  return count === 0 ? t("mergeNothingMoves") : t("mergeAnswersMove", { count, name: target.name });
}

/** The Merge of a library's selection bar. */
export function MergeSelectionButton({
  disabled,
  onClick,
}: {
  disabled?: boolean;
  onClick: () => void;
}) {
  const { t } = useLocale();
  return (
    <Button type="button" variant="outline" disabled={disabled} onClick={onClick}>
      <ArrowsMergeIcon aria-hidden="true" />
      {t("mergeAction")}
    </Button>
  );
}

function ReviewPosition({
  review: { position, total, onMove },
  disabled,
}: {
  review: DuplicateReview;
  disabled: boolean;
}) {
  const { t } = useLocale();
  if (total < 2) return null;
  const first = disabled || position === 0;
  const last = disabled || position === total - 1;
  return (
    <div className="flex items-center gap-2">
      <span role="status" className="type-meta mr-auto tabular-nums">
        {t("duplicateGroupOf", { position: position + 1, total })}
      </span>
      <IconButton
        variant="outline"
        label={t("previous")}
        aria-disabled={first}
        onClick={() => first || onMove(position - 1)}
      >
        <CaretLeftIcon aria-hidden="true" />
      </IconButton>
      <IconButton
        variant="outline"
        label={t("next")}
        aria-disabled={last}
        onClick={() => last || onMove(position + 1)}
      >
        <CaretRightIcon aria-hidden="true" />
      </IconButton>
    </div>
  );
}

function mostUsed<T extends MergeValue>(values: readonly T[]): T | undefined {
  return values.reduce<T | undefined>(
    (best, value) => (best && best.usage >= value.usage ? best : value),
    undefined,
  );
}

/** H12, H16, H61: every library merges its values here. */
export function MergeDialog<T extends MergeValue>({
  request,
  onClose,
  values,
  title,
  usageLabel,
  moveLabel,
  errorMessage,
  onMerge,
  review,
}: {
  /** The values it opens with; with fewer than two it offers a search for the others. */
  request: MergeRequest | null;
  onClose: () => void;
  /** The whole library. A value that leaves it also leaves the dialog. */
  values: readonly T[];
  title: (count: number) => string;
  usageLabel: (value: T) => string;
  /** What moves to the value that stays. */
  moveLabel: (sources: readonly T[], target: T) => string;
  errorMessage: string;
  onMerge: (target: T, sources: readonly T[]) => Promise<unknown>;
  /** Set while the request is a suggested group. */
  review?: DuplicateReview;
}) {
  const { t } = useLocale();
  const messageId = useId();
  const searchId = useId();
  const [shown, setShown] = useState<MergeRequest | null>(null);
  const [added, setAdded] = useState<readonly number[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"merge" | "dismiss" | null>(null);
  // The last request stays on screen while the dialog leaves.
  if (request && request !== shown) {
    setShown(request);
    setAdded(request.suggested ? request.ids : []);
    setChosen(null);
    setError(null);
  }

  const fixed = shown && !shown.suggested ? shown.ids : [];
  const selected = [...fixed, ...added].flatMap(
    (id) => values.find((value) => value.id === id) ?? [],
  );
  const target = selected.find((value) => value.id === chosen) ?? mostUsed(selected);
  const sources = selected.filter((value) => value !== target);
  const searching = fixed.length < 2 || selected.length < 2;

  async function merge() {
    if (!target || sources.length === 0) {
      setError(t("mergeNeedsAnother"));
      return;
    }
    await run("merge", errorMessage, async () => {
      await onMerge(target, sources);
      if (!review) onClose();
    });
  }

  async function run(action: "merge" | "dismiss", failure: string, work: () => Promise<unknown>) {
    setPending(action);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(apiErrorText(cause, t, failure));
    } finally {
      setPending(null);
    }
  }

  return (
    <AlertModal
      open={request !== null}
      onOpenChange={(open) => !open && onClose()}
      title={title(selected.length)}
      description={t("mergeWhichStays")}
      cancelLabel={t("cancel")}
      confirmLabel={t("mergeAction")}
      pending={pending === "merge"}
      busy={pending === "dismiss"}
      onConfirm={() => void merge()}
      secondaryAction={
        review && (
          <Button
            type="button"
            variant="outline"
            disabled={pending !== null}
            loading={pending === "dismiss"}
            onClick={() => void run("dismiss", t("couldNotDismissDuplicates"), review.onDismiss)}
          >
            {t("notDuplicates")}
          </Button>
        )
      }
    >
      <div className="space-y-3">
        {review && <ReviewPosition review={review} disabled={pending !== null} />}
        <RadioGroup
          label={t("mergeWhichStays")}
          value={target?.id ?? null}
          onValueChange={(id) => {
            setChosen(id);
            setError(null);
          }}
          disabled={pending !== null}
          className="max-h-[min(20rem,40dvh)] overflow-y-auto"
        >
          {selected.map((value) => (
            <div key={value.id} className="flex min-w-0 items-start gap-1">
              <div className="min-w-0 flex-1">
                <RadioOption
                  value={value.id}
                  label={
                    <span className="flex justify-between gap-4">
                      <span className="min-w-0 wrap-anywhere">{value.name}</span>{" "}
                      <span className="max-w-1/2 shrink-0 text-right text-muted-foreground tabular-nums">
                        {usageLabel(value)}
                      </span>
                    </span>
                  }
                />
              </div>
              {searching && (
                <IconButton
                  variant="ghost"
                  size="icon-xs"
                  className={added.includes(value.id) ? undefined : "invisible"}
                  disabled={pending !== null || !added.includes(value.id)}
                  label={t("removeItemLabel", { name: value.name })}
                  onClick={() => {
                    setAdded(added.filter((id) => id !== value.id));
                    setError(null);
                  }}
                >
                  <XIcon aria-hidden="true" />
                </IconButton>
              )}
            </div>
          ))}
        </RadioGroup>
        {searching && (
          <EntityCombobox
            aria-labelledby={searchId}
            className="w-full"
            options={values.filter((value) => !selected.includes(value))}
            value=""
            onChange={(id) => {
              setAdded([...added, Number(id)]);
              setError(null);
            }}
            getId={(value) => value.id}
            getLabel={(value) => value.name}
            placeholder={t("mergeAddValue")}
            disabled={pending !== null}
            aria-describedby={error ? messageId : undefined}
            aria-invalid={(error !== null && selected.length < 2) || undefined}
          />
        )}
        <span id={searchId} hidden>
          {t("mergeAddValue")}
        </span>
        {/* One place for the consequence and for what is missing, so the dialog keeps its size. */}
        <div className="min-h-10 text-sm text-pretty wrap-anywhere" aria-live="polite">
          {error ? (
            <FieldError id={messageId}>{error}</FieldError>
          ) : (
            target && sources.length > 0 && <p>{moveLabel(sources, target)}</p>
          )}
        </div>
      </div>
    </AlertModal>
  );
}
