"use client";

// H44: shared by the judging panel and the reviews overview so an evaluation renders identically.

import type { AnswerValue, Question } from "@hackos/shared/questions";
import { useId } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ScaleButtons } from "@/components/common/scale-buttons";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function QuestionField({
  question,
  value,
  disabled,
  readOnly = false,
  onFocus,
  onBlur,
  lockedMessage,
  framed = true,
  error,
  onChange,
}: {
  question: Question;
  /** Seed from storage with `normalizeAnswers`/`defaultValue`. */
  value: AnswerValue | undefined;
  disabled: boolean;
  /** Set while another editor owns the lease. */
  readOnly?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  lockedMessage?: string | null;
  framed?: boolean;
  /** `missingAnswerKey` gives the words for an unanswered question. */
  error?: string;
  onChange: (value: AnswerValue) => void;
}) {
  const { t, language } = useLocale();
  const label = textForDisplay(question.label, language);
  const description = textForDisplay(question.description, language);
  const uniqueId = useId();
  const id = `question-${question.key}-${uniqueId}`;
  const labelId = `${id}-label`;
  const descriptionId = `${id}-description`;
  const lockId = `${id}-lock`;
  const errorId = `${id}-error`;
  const countId = `${id}-count`;
  const textValue = typeof value === "string" ? value : "";
  const counted = question.kind === "long_text";
  const invalid = Boolean(error) || (counted && overLimit(textValue, question.maxLength));
  const describedBy =
    [description && descriptionId, lockedMessage && lockId, counted && countId, error && errorId]
      .filter(Boolean)
      .join(" ") || undefined;
  const controlAria = {
    "aria-labelledby": labelId,
    "aria-describedby": describedBy,
    "aria-required": question.required || undefined,
    "aria-invalid": invalid || undefined,
  };

  return (
    <fieldset
      aria-labelledby={labelId}
      data-question={question.key}
      className={cn("min-w-0 space-y-2", framed ? "rounded-control border p-4" : "py-4")}
    >
      <Label
        id={labelId}
        htmlFor={
          question.kind === "multi_choice" ||
          (question.kind === "scale" && question.max - question.min <= 10)
            ? undefined
            : id
        }
        required={question.required}
        className="type-label"
      >
        {label}
      </Label>
      {description && (
        <p id={descriptionId} className="text-muted-foreground text-sm text-pretty">
          {description}
        </p>
      )}
      {lockedMessage && (
        <p id={lockId} role="status" className="text-muted-foreground text-sm">
          {lockedMessage}
        </p>
      )}
      {question.kind === "scale" && question.max - question.min <= 10 ? (
        <ScaleButtons
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          min={question.min}
          max={question.max}
          value={typeof value === "number" ? value : null}
          onChange={(v) => onChange(v ?? "")}
          disabled={disabled}
          clearSize="xs"
          className="flex-wrap gap-1 overflow-x-visible pb-0"
        />
      ) : question.kind === "scale" || question.kind === "integer" || question.kind === "float" ? (
        <Input
          id={id}
          {...controlAria}
          type="number"
          min={question.min}
          max={question.max}
          step={question.kind === "float" ? "0.1" : "1"}
          value={typeof value === "number" ? value : ""}
          disabled={disabled}
          readOnly={readOnly}
          onFocus={onFocus}
          onBlur={onBlur}
          onChange={(event) =>
            onChange(event.target.value === "" ? "" : Number(event.target.value))
          }
        />
      ) : question.kind === "boolean" ? (
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            {...controlAria}
            checked={Boolean(value)}
            disabled={disabled}
            onCheckedChange={(checked) => onChange(checked === true)}
          />
          <Label id={`${id}-yes`} htmlFor={id} className="font-normal">
            {t("yesLabel")}
          </Label>
        </div>
      ) : question.kind === "single_choice" ? (
        <Select
          value={typeof value === "string" ? value : ""}
          disabled={disabled}
          onValueChange={onChange}
        >
          <SelectTrigger id={id} {...controlAria} className="w-full">
            <SelectValue placeholder={t("selectOptionPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            {question.options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {textForDisplay(option.label, language)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : question.kind === "multi_choice" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {question.options.map((option) => {
            const selected = Array.isArray(value) && value.includes(option.value);
            return (
              <div key={option.value} className="flex items-center gap-2">
                <Checkbox
                  id={`${id}-${option.value}`}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  checked={selected}
                  disabled={disabled}
                  onCheckedChange={(checked) => {
                    const current = Array.isArray(value) ? value : [];
                    onChange(
                      checked
                        ? [...current, option.value]
                        : current.filter((item) => item !== option.value),
                    );
                  }}
                />
                <Label htmlFor={`${id}-${option.value}`} className="font-normal">
                  {textForDisplay(option.label, language)}
                </Label>
              </div>
            );
          })}
        </div>
      ) : question.kind === "long_text" ? (
        <>
          <Textarea
            id={id}
            {...controlAria}
            value={textValue}
            disabled={disabled}
            readOnly={readOnly}
            onFocus={onFocus}
            onBlur={onBlur}
            onChange={(event) => onChange(event.target.value)}
          />
          <CharacterCount id={countId} value={textValue} max={question.maxLength} />
        </>
      ) : (
        <Input
          id={id}
          {...controlAria}
          value={typeof value === "string" ? value : ""}
          maxLength={question.maxLength}
          disabled={disabled}
          readOnly={readOnly}
          onFocus={onFocus}
          onBlur={onBlur}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </fieldset>
  );
}
