"use client";

// H44: shared by the judging panel and the reviews overview so an evaluation renders identically.

import type { AnswerValue, Question } from "@hackos/shared/questions";
import { useId } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { ScaleButtons } from "@/components/common/scale-buttons";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { surfaceVariants } from "@/components/ui/surface";
import { Textarea } from "@/components/ui/textarea";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const COUNT_FROM = 0.8;

export function QuestionField({
  question,
  value,
  disabled,
  aside,
  framed = true,
  error,
  onChange,
}: {
  question: Question;
  /** Seed from storage with `normalizeAnswers`/`defaultValue`. */
  value: AnswerValue | undefined;
  disabled: boolean;
  /** Beside the question, in a quiet voice: what it counts for. */
  aside?: React.ReactNode;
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
  const errorId = `${id}-error`;
  const countId = `${id}-count`;
  const textValue = typeof value === "string" ? value : "";
  // Loose in a sheet, the count waits until the limit is near.
  const counted =
    question.kind === "long_text" &&
    (framed || textValue.length >= question.maxLength * COUNT_FROM);
  const invalid =
    Boolean(error) || (question.kind === "long_text" && overLimit(textValue, question.maxLength));
  const describedBy =
    [description && descriptionId, counted && countId, error && errorId]
      .filter(Boolean)
      .join(" ") || undefined;
  const buttons = question.kind === "scale" && question.max - question.min <= 10;
  // Short answers fit beside their question, so a whole sheet is in sight.
  const inRow = !framed && !description && (buttons || question.kind === "boolean");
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
      className={cn(
        "min-w-0 space-y-2",
        framed ? surfaceVariants() : "py-2",
        inRow &&
          (buttons
            ? "@xl:flex @xl:flex-wrap @xl:items-center @xl:justify-between @xl:gap-x-4 @xl:space-y-0"
            : "@xs:flex @xs:flex-wrap @xs:items-center @xs:justify-between @xs:gap-x-4 @xs:space-y-0"),
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <Label
          id={labelId}
          htmlFor={
            question.kind === "multi_choice" || question.kind === "boolean" || buttons
              ? undefined
              : id
          }
          required={question.required}
          className="type-label"
        >
          {label}
        </Label>
        {aside && <span className="type-meta shrink-0 tabular-nums">{aside}</span>}
      </div>
      {description && <Hint id={descriptionId}>{description}</Hint>}
      {buttons ? (
        <ScaleButtons
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          min={question.min}
          max={question.max}
          value={typeof value === "number" ? value : null}
          onChange={(v) => onChange(v ?? "")}
          disabled={disabled}
          clearSize={framed ? "xs" : undefined}
          toggles={!framed}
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
          onChange={(event) =>
            onChange(event.target.value === "" ? "" : Number(event.target.value))
          }
        />
      ) : question.kind === "boolean" ? (
        <RadioGroup
          label={label}
          layout="inline"
          value={typeof value === "boolean" ? String(value) : null}
          disabled={disabled}
          onValueChange={(answer) => onChange(answer === "true")}
        >
          <RadioOption value="true" label={t("yesLabel")} />
          <RadioOption value="false" label={t("noLabel")} />
        </RadioGroup>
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
            onChange={(event) => onChange(event.target.value)}
          />
          {counted && <CharacterCount id={countId} value={textValue} max={question.maxLength} />}
        </>
      ) : (
        <Input
          id={id}
          {...controlAria}
          value={typeof value === "string" ? value : ""}
          maxLength={question.maxLength}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </fieldset>
  );
}
