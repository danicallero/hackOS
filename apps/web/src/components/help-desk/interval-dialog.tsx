"use client";
import { instantToWallClock, wallClockToInstant } from "@hackos/shared/event-time";
import { useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { apiErrorText } from "@/lib/api-error-text";
import { useEventTimeZone } from "@/lib/event-time";
import type { AvailabilityInterval } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";

/** H62, H64 */
export function IntervalDialog({
  title,
  submitLabel,
  initial,
  incompleteMessage,
  validate,
  summary,
  pending,
  error,
  onClose,
  onSave,
  onRemove,
  removeLabel,
}: {
  title: string;
  submitLabel: string;
  initial: AvailabilityInterval | null;
  incompleteMessage: string;
  validate: (interval: AvailabilityInterval) => string | null;
  summary?: (interval: AvailabilityInterval) => string | null;
  pending: boolean;
  error: unknown;
  onClose: () => void;
  onSave: (interval: AvailabilityInterval) => void;
  onRemove?: () => void;
  removeLabel: string;
}) {
  const { t } = useLocale();
  const id = useId();
  const zone = useEventTimeZone();
  const [from, setFrom] = useState(() =>
    instantToWallClock(initial?.startsAt ?? "", zone).slice(0, 16),
  );
  const [to, setTo] = useState(() => instantToWallClock(initial?.endsAt ?? "", zone).slice(0, 16));
  const [submitted, setSubmitted] = useState(false);
  const startsAt = from ? wallClockToInstant(from, zone) : null;
  const endsAt = to ? wallClockToInstant(to, zone) : null;
  const ordered = !!startsAt && !!endsAt && Date.parse(endsAt) > Date.parse(startsAt);
  const interval = startsAt && endsAt && ordered ? { startsAt, endsAt } : null;
  const problem = interval ? validate(interval) : null;
  const message =
    !startsAt || !endsAt
      ? submitted
        ? incompleteMessage
        : null
      : !ordered
        ? t("helpDeskIntervalOrder")
        : problem;
  const note = interval && !problem ? (summary?.(interval) ?? null) : null;
  return (
    <Modal
      open
      pending={pending}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      footer={
        <>
          {onRemove ? (
            <Button variant="outline" onClick={onRemove} disabled={pending}>
              {removeLabel}
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {t("cancel")}
          </Button>
          <SubmitButton form={id} pending={pending}>
            {submitLabel}
          </SubmitButton>
        </>
      }
    >
      <form
        id={id}
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          // The dialog sits inside the caller's form in the React tree.
          event.stopPropagation();
          setSubmitted(true);
          if (interval && !message) onSave(interval);
        }}
      >
        <fieldset disabled={pending} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${id}-from`} required>
              {t("helpDeskFrom")}
            </Label>
            <DateTimeInput
              id={`${id}-from`}
              aria-required
              type="datetime-local"
              value={from}
              onChange={setFrom}
              aria-describedby={`${id}-status`}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${id}-to`} required>
              {t("helpDeskTo")}
            </Label>
            <DateTimeInput
              id={`${id}-to`}
              aria-required
              type="datetime-local"
              value={to}
              onChange={setTo}
              aria-describedby={`${id}-status`}
            />
          </div>
          {message ? (
            <FieldError id={`${id}-status`}>{message}</FieldError>
          ) : (
            <Hint id={`${id}-status`}>{note}</Hint>
          )}
        </fieldset>
        {error ? (
          <ContextualError message={apiErrorText(error, t, t("helpDeskSaveError"))} />
        ) : null}
      </form>
    </Modal>
  );
}
