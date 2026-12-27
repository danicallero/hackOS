"use client";

// H44, H46

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { isWeighted } from "@hackos/shared/judging-scores";
import type { Question } from "@hackos/shared/questions";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useId, useRef, useState } from "react";
import {
  BuilderList,
  BuilderRowMenu,
  closeForDrag,
  rowUnderPointer,
} from "@/components/common/builder-row";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { SortableArea } from "@/components/common/sortable-area";
import { OptionsEditor } from "@/components/forms/field-editor/options-editor";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Hint } from "@/components/ui/hint";
import { IconButton } from "@/components/ui/icon-button";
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
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import {
  type CriterionType,
  copyOfCriterion,
  criterionType,
  isRanged,
  type JudgingForm,
  type JudgingFormKind,
  judgingFormKind,
  newCriterion,
  newOption,
  scoreRange,
  weightSum,
  withEqualWeights,
  withoutWeights,
  withRange,
  withType,
  withWeight,
} from "@/lib/judging-form";
import type { MessageKey } from "@/lib/message-key";
import { cn } from "@/lib/utils";

const KINDS: { value: JudgingFormKind; label: MessageKey; description: MessageKey }[] = [
  { value: "queue", label: "judgingFormQueue", description: "judgingFormQueueDesc" },
  { value: "notes", label: "judgingFormNotes", description: "judgingFormNotesDesc" },
  { value: "sheet", label: "judgingFormSheet", description: "judgingFormSheetDesc" },
  { value: "weighted", label: "judgingFormWeighted", description: "judgingFormWeightedDesc" },
];

const TYPES: { value: CriterionType; label: MessageKey }[] = [
  { value: "score", label: "criterionScore" },
  { value: "boolean", label: "typeBoolean" },
  { value: "choice", label: "criterionChoice" },
  { value: "text", label: "criterionText" },
];

/** The header and every row share the columns; a narrow list puts the settings under the name. */
const rowGrid = (weighted: boolean) =>
  cn(
    "grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 px-(--inset-compact)",
    weighted
      ? "@3xl:grid-cols-[1.5rem_minmax(0,1fr)_9rem_10rem_5rem_5rem]"
      : "@3xl:grid-cols-[1.5rem_minmax(0,1fr)_9rem_10rem_5rem]",
  );

export function JudgingFormEditor({
  value,
  onChange,
  started = false,
  disabled = false,
}: {
  value: JudgingForm;
  onChange: (value: JudgingForm) => void;
  /** Teams have been evaluated: only the weights and who scores may still change. */
  started?: boolean;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const { questions, scoring } = value;
  const [chosen, setChosen] = useState<JudgingFormKind | null>(null);
  // Trying another kind must not cost the criteria already written.
  const setAside = useRef<Question[]>([]);
  const kind = judgingFormKind(value, chosen);
  const hasCriteria = questions.length > 0;

  const choose = (next: JudgingFormKind) => {
    setChosen(next);
    const kept = hasCriteria ? questions : started ? [] : setAside.current;
    if (hasCriteria) setAside.current = questions;
    const criteria = kept.length > 0 || started ? kept : [newCriterion([])];
    onChange({
      scoring: next === "queue" ? "none" : scoring === "none" ? "each_judge" : scoring,
      questions: {
        queue: questions,
        notes: [],
        sheet: withoutWeights(criteria),
        weighted: criteria.some((question) => isWeighted(question))
          ? criteria
          : withEqualWeights(criteria),
      }[next],
    });
  };
  const wouldChangeCriteria = (option: JudgingFormKind) =>
    option !== "queue" && (option === "notes") === hasCriteria;

  return (
    <div className="space-y-(--space-within-section)">
      {started && <Alert>{t("judgingFormStarted")}</Alert>}
      <RadioGroup
        label={t("judgingFormKind")}
        showLabel
        variant="card"
        layout="grid"
        value={kind}
        disabled={disabled}
        onValueChange={choose}
      >
        {KINDS.map((option) => (
          <RadioOption
            key={option.value}
            value={option.value}
            label={t(option.label)}
            description={t(option.description)}
            disabled={started && wouldChangeCriteria(option.value)}
          />
        ))}
      </RadioGroup>
      {kind !== "queue" && (
        <RadioGroup
          label={t("judgingWho")}
          showLabel
          variant="card"
          layout="grid"
          value={scoring}
          disabled={disabled}
          onValueChange={(next) => onChange({ questions, scoring: next })}
        >
          <RadioOption
            value="each_judge"
            label={t("judgingWhoEach")}
            description={kind === "notes" ? undefined : t("judgingWhoEachDesc")}
          />
          <RadioOption
            value="room_scorer"
            label={t("judgingWhoOne")}
            description={t("judgingWhoOneDesc")}
          />
        </RadioGroup>
      )}
      {(kind === "sheet" || kind === "weighted") && (
        <CriteriaTable
          questions={questions}
          weighted={kind === "weighted"}
          frozen={started}
          disabled={disabled}
          onChange={(next) => {
            // Clearing the last weight to type another must not turn it into a plain score sheet.
            setChosen(kind);
            onChange({ scoring, questions: next });
          }}
        />
      )}
    </div>
  );
}

function CriteriaTable({
  questions,
  weighted,
  frozen,
  disabled,
  onChange,
}: {
  questions: Question[];
  weighted: boolean;
  /** Only the weights may change. */
  frozen: boolean;
  disabled: boolean;
  onChange: (questions: Question[]) => void;
}) {
  const { t } = useLocale();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [addedKey, setAddedKey] = useState<string | null>(null);
  const locked = disabled || frozen;
  const total = weightSum(questions);

  const replace = (index: number, question: Question) =>
    onChange(questions.map((existing, i) => (i === index ? question : existing)));
  const insert = (index: number, question: Question) => {
    onChange([...questions.slice(0, index), question, ...questions.slice(index)]);
    setAddedKey(question.key);
  };
  const reorder = ({ active, over }: DragEndEvent) => {
    const from = questions.findIndex((question) => question.key === active.id);
    const to = questions.findIndex((question) => question.key === over?.id);
    if (from >= 0 && to >= 0 && from !== to) onChange(arrayMove(questions, from, to));
  };

  return (
    <div className="space-y-2">
      <SortableArea
        modifiers={[rowUnderPointer]}
        onDragStart={(event) => closeForDrag(event, () => setOpenKey(null))}
        onDragEnd={reorder}
      >
        <BuilderList>
          <div
            aria-hidden="true"
            className={cn(
              rowGrid(weighted),
              "type-label text-muted-foreground hidden h-10 @3xl:grid",
            )}
          >
            <span />
            <span>{t("criterion")}</span>
            <span>{t("colType")}</span>
            <span>{t("criterionRange")}</span>
            {weighted && <span>{t("criterionWeight")}</span>}
            <span />
          </div>
          <SortableContext
            items={questions.map((question) => question.key)}
            strategy={verticalListSortingStrategy}
          >
            {questions.map((question, index) => (
              <SortableItem key={question.key} id={question.key}>
                {(drag) => (
                  <CriterionRow
                    question={question}
                    index={index}
                    count={questions.length}
                    weighted={weighted}
                    locked={locked}
                    weightDisabled={disabled}
                    autoFocus={question.key === addedKey}
                    open={question.key === openKey}
                    onOpenChange={(open) => setOpenKey(open ? question.key : null)}
                    dragHandle={
                      <DragHandle {...drag} label={t("dragToReorder")} disabled={locked} />
                    }
                    onChange={(next) => replace(index, next)}
                    onMove={(dir) => onChange(arrayMove(questions, index, index + dir))}
                    onDuplicate={() => insert(index + 1, copyOfCriterion(question, questions))}
                    onRemove={() => onChange(questions.filter((_, i) => i !== index))}
                  />
                )}
              </SortableItem>
            ))}
          </SortableContext>
          {!frozen && (
            <div className="px-1 py-2">
              <Button
                type="button"
                variant="ghost"
                disabled={disabled}
                onClick={() => insert(questions.length, newCriterion(questions))}
              >
                <PlusIcon aria-hidden="true" className="size-4" />
                {t("addCriterion")}
              </Button>
            </div>
          )}
        </BuilderList>
      </SortableArea>
      {weighted && total !== 100 && total > 0 && (
        <Hint role="status">{t("weightsNotHundred", { total })}</Hint>
      )}
    </div>
  );
}

function CriterionRow({
  question,
  index,
  count,
  weighted,
  locked,
  weightDisabled,
  autoFocus,
  open,
  onOpenChange,
  dragHandle,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
}: {
  question: Question;
  index: number;
  count: number;
  weighted: boolean;
  locked: boolean;
  weightDisabled: boolean;
  autoFocus: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dragHandle: React.ReactNode;
  onChange: (question: Question) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const { t, language } = useLocale();
  const settingsId = useId();
  const type = criterionType(question);
  const range = scoreRange(question);
  const name = textForDisplay(question.label, language) || `${t("criterion")} ${index + 1}`;
  const named = (label: string) => `${label}, ${name}`;

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be the grid its columns need.
    <div role="group" aria-label={name} data-builder-item="" className="bg-background">
      <div className={cn(rowGrid(weighted), "py-2")}>
        {dragHandle}
        <MultilingualInput
          label={t("criterion")}
          hideLabel
          placeholder={t("criterion")}
          value={question.label}
          autoFocus={autoFocus}
          disabled={locked}
          onChange={(label) => onChange({ ...question, label })}
        />
        <div className="col-start-2 col-end-4 row-start-2 flex flex-wrap items-center gap-2 @3xl:contents">
          <Select
            value={type}
            disabled={locked}
            onValueChange={(next) => {
              onChange(withType(question, next as CriterionType));
              if (next === "choice") onOpenChange(true);
            }}
          >
            <SelectTrigger aria-label={named(t("colType"))} className="w-36 @3xl:w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {t(option.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            {range && (
              <>
                <NumberCell
                  label={named(t("minimumLabel"))}
                  value={range.min}
                  disabled={locked}
                  onChange={(min) => onChange(withRange(question, { ...range, min }))}
                />
                <span aria-hidden="true" className="text-muted-foreground">
                  –
                </span>
                <NumberCell
                  label={named(t("maximumLabel"))}
                  value={range.max}
                  disabled={locked}
                  onChange={(max) => onChange(withRange(question, { ...range, max }))}
                />
              </>
            )}
            {"options" in question && (
              <Button type="button" variant="link" onClick={() => onOpenChange(!open)}>
                {t(question.options.length === 1 ? "optionCountOne" : "optionCountOther", {
                  count: question.options.length,
                })}
              </Button>
            )}
          </div>
          {weighted && (
            <div className="flex items-center gap-2">
              {range && (
                <>
                  <span aria-hidden="true" className="text-muted-foreground text-sm @3xl:hidden">
                    {t("criterionWeight")}
                  </span>
                  <NumberCell
                    label={named(t("criterionWeight"))}
                    value={isWeighted(question) ? question.weight : undefined}
                    disabled={weightDisabled || !isRanged(question)}
                    onChange={(weight) => onChange(withWeight(question, weight || undefined))}
                  />
                </>
              )}
            </div>
          )}
        </div>
        <div className="col-start-3 row-start-1 flex justify-end @3xl:col-auto @3xl:row-auto">
          <IconButton
            data-builder-toggle=""
            variant="ghost"
            label={t("criterionSettings", { name })}
            aria-expanded={open}
            aria-controls={open ? settingsId : undefined}
            onClick={() => onOpenChange(!open)}
          >
            <CaretDownIcon
              aria-hidden="true"
              className={cn("transition-transform", open && "rotate-180")}
            />
          </IconButton>
          {!locked && (
            <BuilderRowMenu
              name={name}
              index={index}
              count={count}
              onMove={onMove}
              onDuplicate={onDuplicate}
              onRemove={onRemove}
            />
          )}
        </div>
      </div>
      {open && (
        <div id={settingsId} className="space-y-4 px-(--inset-compact) pb-4 pl-11">
          <CriterionSettings question={question} disabled={locked} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function CriterionSettings({
  question,
  disabled,
  onChange,
}: {
  question: Question;
  disabled: boolean;
  onChange: (question: Question) => void;
}) {
  const { t, language } = useLocale();
  const range = scoreRange(question);
  return (
    <>
      {"options" in question && (
        <OptionsEditor
          options={question.options}
          primaryLocale={language}
          valueFollowsLabel={false}
          disabled={disabled}
          newOption={() => newOption(question.options)}
          onChange={(options) => onChange({ ...question, options })}
        />
      )}
      <MultilingualInput
        label={t("descriptionLabel")}
        textarea
        value={question.description ?? EMPTY_I18N}
        disabled={disabled}
        onChange={(description) => onChange({ ...question, description })}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-3">
        {/* A weighted score is always needed: a blank would leave the team without a total. */}
        {!isWeighted(question) && (
          <Setting
            label={t("required")}
            checked={question.required}
            disabled={disabled}
            onChange={(required) => onChange({ ...question, required })}
          />
        )}
        {range && (
          <Setting
            label={t("allowDecimals")}
            checked={range.decimals}
            disabled={disabled}
            onChange={(decimals) => onChange(withRange(question, { ...range, decimals }))}
          />
        )}
        {"options" in question && (
          <Setting
            label={t("allowSeveralAnswers")}
            checked={question.kind === "multi_choice"}
            disabled={disabled}
            onChange={(several) =>
              onChange({ ...question, kind: several ? "multi_choice" : "single_choice" })
            }
          />
        )}
      </div>
    </>
  );
}

function Setting({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next === true)}
      />
      <Label htmlFor={id}>{label}</Label>
    </div>
  );
}

/** Keeps what is being typed, such as "0." or "-", until it is a number. */
function NumberCell({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number | undefined;
  disabled: boolean;
  onChange: (value: number | undefined) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <Input
      aria-label={label}
      inputMode="decimal"
      className="w-16 text-right tabular-nums"
      value={typed ?? value ?? ""}
      disabled={disabled}
      onBlur={() => setTyped(null)}
      onChange={(event) => {
        const text = event.target.value;
        setTyped(text);
        const number = Number(text.replace(",", "."));
        if (text.trim() === "") onChange(undefined);
        else if (Number.isFinite(number)) onChange(number);
      }}
    />
  );
}
