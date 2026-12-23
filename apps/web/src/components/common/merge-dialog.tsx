"use client";

import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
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

export interface MergeValue {
  id: number;
  name: string;
  /** What a merge would move away from this value. */
  usage: number;
}

export interface MergeRequest {
  ids: readonly number[];
}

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
}) {
  const { t } = useLocale();
  const messageId = useId();
  const searchId = useId();
  const [shown, setShown] = useState<MergeRequest | null>(null);
  const [added, setAdded] = useState<readonly number[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // The last request stays on screen while the dialog leaves.
  if (request && request !== shown) {
    setShown(request);
    setAdded([]);
    setChosen(null);
    setError(null);
  }

  const selected = [...(shown?.ids ?? []), ...added].flatMap(
    (id) => values.find((value) => value.id === id) ?? [],
  );
  const target = selected.find((value) => value.id === chosen) ?? mostUsed(selected);
  const sources = selected.filter((value) => value !== target);
  const searching = (shown?.ids.length ?? 0) < 2 || selected.length < 2;

  async function merge() {
    if (!target || sources.length === 0) {
      setError(t("mergeNeedsAnother"));
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onMerge(target, sources);
      onClose();
    } catch (cause) {
      setError(apiErrorText(cause, t, errorMessage));
    } finally {
      setPending(false);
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
      pending={pending}
      onConfirm={() => void merge()}
    >
      <div className="space-y-3">
        <RadioGroup
          label={t("mergeWhichStays")}
          value={target?.id ?? null}
          onValueChange={(id) => {
            setChosen(id);
            setError(null);
          }}
          disabled={pending}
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
                  disabled={pending || !added.includes(value.id)}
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
            disabled={pending}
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
