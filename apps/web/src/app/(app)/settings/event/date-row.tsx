"use client";

// One event date in the calendar: its time and name, and its editor in place (H17, H24, H47).

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { DateTimeInput } from "@/components/common/datetime-input";
import { ChoiceRow, Row } from "@/components/common/form-rows";
import { PlainButton } from "@/components/common/plain-button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { FOLLOW, isFollowing, type Moment, type Values } from "./dates-model";

export const dateRowId = (key: string) => `date-${key}`;

export function DateRow({
  moment,
  values,
  dated,
  time,
  before,
  status,
  error,
  warning,
  open,
  custom,
  suggestedDay,
  onToggle,
  onChoose,
  onChange,
  onCustom,
  onSettled,
}: {
  moment: Moment;
  values: Values;
  /** Rows of a day lead with their time; undated rows have none to show. */
  dated: boolean;
  time: string;
  /** The saved date, while the row differs from it. */
  before?: string;
  status?: string;
  error?: string;
  /** A consequence worth knowing that does not stop the save. */
  warning?: string;
  open: boolean;
  /** The row has, or is being given, a date of its own. */
  custom: boolean;
  suggestedDay: string;
  onToggle: () => void;
  /** An answer that needs no date. */
  onChoose: (value: string) => void;
  onChange: (value: string) => void;
  onCustom: () => void;
  onSettled: () => void;
}) {
  const { t } = useLocale();
  const id = dateRowId(moment.key);
  const label = t(moment.label);
  const following = isFollowing(moment, values);
  const choice = following
    ? moment.follows?.label
    : !values[moment.key] && moment.unset
      ? moment.unset
      : undefined;
  const details = [moment.context, choice && t(choice)].filter(Boolean);
  const note = error ? `${id}-error` : warning ? `${id}-warning` : undefined;
  const choices = moment.follows !== undefined || moment.unset !== undefined;

  return (
    <Row
      marker={
        dated ? (
          <span className="flex h-10 w-11 shrink-0 items-center text-sm tabular-nums">{time}</span>
        ) : undefined
      }
      error={error}
      errorId={`${id}-error`}
      className="flex-col items-stretch justify-center gap-0"
    >
      <PlainButton
        type="button"
        id={id}
        aria-expanded={open}
        aria-controls={open ? `${id}-editor` : undefined}
        aria-describedby={note}
        onClick={onToggle}
        className="flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-3 rounded-control py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1 text-sm">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{label}</span>
            {details.map((detail) => (
              <span key={detail} className="text-muted-foreground">
                {detail}
              </span>
            ))}
          </span>
          {before && (
            <span className="block text-muted-foreground text-xs">
              {t("dateBefore", { value: before })}
            </span>
          )}
        </span>
        <CaretDownIcon
          aria-hidden="true"
          className={cn("size-4 shrink-0 text-muted-foreground", open && "rotate-180")}
        />
      </PlainButton>
      {open && (
        // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be named by the row's own button.
        <div
          id={`${id}-editor`}
          role="group"
          aria-labelledby={id}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) onSettled();
          }}
          className="space-y-3 pb-4"
        >
          {moment.description && (
            <p className="text-muted-foreground text-sm">{t(moment.description)}</p>
          )}
          {status && <p className="text-sm">{status}</p>}
          {choices && (
            <div>
              {moment.follows && (
                <ChoiceRow
                  type="radio"
                  name={`${id}-when`}
                  className="pl-0"
                  label={t(moment.follows.label)}
                  checked={!custom && following}
                  onChange={() => onChoose(FOLLOW)}
                />
              )}
              {moment.unset && (
                <ChoiceRow
                  type="radio"
                  name={`${id}-when`}
                  className="pl-0"
                  label={t(moment.unset)}
                  checked={!custom && !following}
                  onChange={() => onChoose("")}
                />
              )}
              <ChoiceRow
                type="radio"
                name={`${id}-when`}
                className="pl-0"
                label={t("chooseDateAndTime")}
                checked={custom}
                onChange={onCustom}
              />
            </div>
          )}
          {(custom || !choices) && (
            <div className={cn("sm:ml-0 sm:max-w-80", dated && "-ml-14")}>
              <DateTimeInput
                aria-label={label}
                aria-invalid={error ? true : undefined}
                aria-describedby={note}
                value={values[moment.key]}
                suggestedDate={suggestedDay}
                onChange={onChange}
                className="border-0 bg-muted shadow-none"
              />
            </div>
          )}
        </div>
      )}
      {warning && !error && (
        <p id={`${id}-warning`} role="status" className="flex gap-2 pb-3 text-sm">
          <WarningIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
          {warning}
        </p>
      )}
    </Row>
  );
}
