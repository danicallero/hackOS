"use client";

import { closestCenter, DndContext, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  type I18nText,
  type Question,
  type QuestionKind,
  questionnaireSchema,
} from "@hackos/shared/questions";
import { CheckSquareIcon } from "@phosphor-icons/react/dist/csr/CheckSquare";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/csr/GraduationCap";
import { HashIcon } from "@phosphor-icons/react/dist/csr/Hash";
import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { QuestionIcon as QuestionMarkIcon } from "@phosphor-icons/react/dist/csr/Question";
import { RadioButtonIcon } from "@phosphor-icons/react/dist/csr/RadioButton";
import { SlidersHorizontalIcon } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { TextTIcon } from "@phosphor-icons/react/dist/csr/TextT";
import { ToggleLeftIcon } from "@phosphor-icons/react/dist/csr/ToggleLeft";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useMemo, useRef, useState } from "react";
import {
  BuilderList,
  BuilderRow,
  BuilderRowMenu,
  BuilderRowPreview,
  closeForDrag,
  rowUnderPointer,
  toggleInPlace,
} from "@/components/common/builder-row";
import { DragHandle, SortableItem, SortableOverlay } from "@/components/common/drag-handle";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { OptionsEditor } from "@/components/forms/field-editor/options-editor";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { LOCALES } from "@/lib/application-form";
import { i18nWithEnglishFallback, type Prize } from "@/lib/challenges";
import { type Translate, useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import { openJudgingDemo } from "@/lib/judging-demo-form";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";

type BuilderKind = QuestionKind;

function buildQuestionTypes(
  t: Translate,
): { kind: BuilderKind; label: string; description: string }[] {
  return [
    { kind: "scale", label: t("typeNumeric010"), description: t("typeNumeric010Desc") },
    { kind: "integer", label: t("typeInteger"), description: t("typeIntegerDesc") },
    { kind: "float", label: t("typeFloat"), description: t("typeFloatDesc") },
    { kind: "short_text", label: t("fieldKindText"), description: t("typeShortTextDesc") },
    { kind: "long_text", label: t("fieldKindTextarea"), description: t("typeLongTextDesc") },
    { kind: "boolean", label: t("typeBoolean"), description: t("typeBooleanDesc") },
    { kind: "single_choice", label: t("fieldKindSelect"), description: t("typeSingleChoiceDesc") },
    {
      kind: "multi_choice",
      label: t("fieldKindMultiselect"),
      description: t("typeMultiChoiceDesc"),
    },
  ];
}

function questionTypeLabel(kind: string, t: Translate): string {
  return buildQuestionTypes(t).find((type) => type.kind === kind)?.label ?? kind;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_.-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

function defaultQuestion(kind: BuilderKind, index: number, t: Translate): Question {
  const base = {
    key: `${kind}_${index + 1}`,
    label: { ...EMPTY_I18N, en: questionTypeLabel(kind, t) },
    required: true,
  };
  if (kind === "scale") return { ...base, kind, min: 0, max: 10 };
  if (kind === "integer") return { ...base, kind };
  if (kind === "float") return { ...base, kind };
  if (kind === "short_text") return { ...base, kind, maxLength: 280 };
  if (kind === "long_text") return { ...base, kind, maxLength: 5000 };
  if (kind === "single_choice" || kind === "multi_choice") {
    return {
      ...base,
      kind,
      options: [
        { value: "option_1", label: { ...EMPTY_I18N, en: "Option 1" } },
        { value: "option_2", label: { ...EMPTY_I18N, en: "Option 2" } },
      ],
    };
  }
  return { ...base, kind: "boolean" };
}

export function normalizeQuestions(questions: Question[]): Question[] {
  return questionnaireSchema.parse(
    questions.map((question) => {
      if (!question.label.en.trim()) {
        throw new Error(`Question "${question.key || "untitled"}" needs an English label.`);
      }
      const normalized = {
        ...question,
        label: i18nWithEnglishFallback(question.label),
        description: question.description?.en?.trim()
          ? i18nWithEnglishFallback(question.description)
          : undefined,
      };
      if (normalized.kind === "single_choice" || normalized.kind === "multi_choice") {
        return {
          ...normalized,
          options: normalized.options.map((option) => ({
            value: option.value.trim(),
            label: i18nWithEnglishFallback(requireOptionLabel(question.key, option.label)),
          })),
        };
      }
      return normalized;
    }),
  );
}

function requireOptionLabel(questionKey: string, label: I18nText): I18nText {
  if (!label.en.trim()) throw new Error(`An option in "${questionKey}" needs an English label.`);
  return label;
}

export function normalizePrizes(prizes: Prize[]): Prize[] {
  return prizes
    .map((prize) => ({ name: prize.name.trim(), link: prize.link?.trim() || null }))
    .filter((prize) => prize.name.length > 0);
}

function languageKey(language: Language): "englishTag" | "spanishTag" | "galicianTag" {
  return language === "en" ? "englishTag" : language === "es" ? "spanishTag" : "galicianTag";
}

export function PrizeBuilder({
  value,
  onChange,
}: {
  value: Prize[];
  onChange: (value: Prize[]) => void;
}) {
  const { t } = useLocale();
  const add = () => onChange([...value, { name: "", link: null }]);
  const update = (index: number, patch: Partial<Prize>) =>
    onChange(value.map((prize, i) => (i === index ? { ...prize, ...patch } : prize)));
  const remove = (index: number) => onChange(value.filter((_, i) => i !== index));

  return (
    <div className="space-y-2">
      {value.map((prize, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: prizes have no id and every input is controlled.
        <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-center">
          <Input
            value={prize.name}
            placeholder={t("prizeNameLabel")}
            aria-label={t("prizeAriaName", { index: index + 1 })}
            onChange={(event) => update(index, { name: event.target.value })}
          />
          <Input
            value={prize.link ?? ""}
            type="url"
            placeholder={t("prizeLinkOptionalPlaceholder")}
            aria-label={t("prizeAriaLink", { index: index + 1 })}
            onChange={(event) => update(index, { link: event.target.value })}
          />
          <IconButton
            variant="ghost"
            label={t("removePrizeAria", { index: index + 1 })}
            onClick={() => remove(index)}
          >
            <TrashIcon aria-hidden="true" className="size-4" />
          </IconButton>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={add}>
        <PlusIcon aria-hidden="true" className="size-4" />
        {value.length === 0 ? t("addPrize") : t("addAnotherPrize")}
      </Button>
    </div>
  );
}

/** H39, H44 */
export function TryJudgingForm({ title, questions }: { title?: string; questions: Question[] }) {
  const { t } = useLocale();

  function open() {
    let normalized: Question[];
    try {
      normalized = normalizeQuestions(questions);
    } catch {
      toast.error(t("checkBuilderFields"), t("judgingDemoTryForm"));
      return;
    }
    if (!openJudgingDemo({ title: title?.trim() || undefined, questions: normalized }))
      toast.error(t("judgingDemoBlocked"), t("judgingDemoTryForm"));
  }

  return (
    <Button type="button" variant="outline" onClick={open}>
      <GraduationCapIcon aria-hidden="true" className="size-4" />
      {t("judgingDemoTryForm")}
    </Button>
  );
}

/**
 * H30/H44, #423: a judging panel is always a flat list, without the sections of the form field
 * editor.
 */
export function JudgingPanelBuilder({
  value,
  onChange,
  disabled = false,
}: {
  value: Question[];
  onChange: (value: Question[]) => void;
  disabled?: boolean;
}) {
  const { t, language } = useLocale();
  const questionTypes = useMemo(() => buildQuestionTypes(t), [t]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const dndSensors = useSortableSensors();

  const update = (index: number, question: Question) =>
    onChange(value.map((existing, i) => (i === index ? question : existing)));
  const move = (index: number, dir: -1 | 1) => {
    const next = [...value];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
    setActiveIndex((prev) => (prev === index ? target : prev === target ? index : prev));
  };
  const remove = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
    setActiveIndex((prev) => (prev === index ? null : prev));
  };
  const duplicate = (index: number) => {
    const source = value[index];
    const existingKeys = new Set(value.map((q) => q.key));
    let key = `${source.key}_copy`;
    while (existingKeys.has(key)) key = `${key}_copy`;
    const copy: Question = { ...source, key };
    const next = [...value];
    next.splice(index + 1, 0, copy);
    onChange(next);
    setActiveIndex(index + 1);
  };

  function handleDragStart(event: DragStartEvent) {
    if (activeIndex !== null && value[activeIndex]?.key === event.active.id)
      closeForDrag(event, () => setActiveIndex(null));
    setDragId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    setDragId(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = value.findIndex((question) => question.key === active.id);
    const newIndex = value.findIndex((question) => question.key === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    onChange(arrayMove(value, oldIndex, newIndex));
    setActiveIndex((prev) =>
      prev === null
        ? prev
        : arrayMove(
            value.map((_, i) => i),
            oldIndex,
            newIndex,
          ).indexOf(prev),
    );
  }

  const addField = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" disabled={disabled}>
          <PlusIcon aria-hidden="true" className="size-4" />
          {t("addField")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {questionTypes.map((type) => (
          <DropdownMenuItem
            key={type.kind}
            onSelect={() => {
              onChange([...value, defaultQuestion(type.kind, value.length, t)]);
              setActiveIndex(value.length);
            }}
          >
            <QuestionIcon kind={type.kind} />
            <div>
              <div>{type.label}</div>
              <div className="text-muted-foreground text-xs">{type.description}</div>
            </div>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (value.length === 0) return addField;

  const dragged = value.find((question) => question.key === dragId);

  return (
    <DndContext
      sensors={dndSensors}
      modifiers={[rowUnderPointer]}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setDragId(null)}
    >
      <BuilderList>
        <SortableContext
          items={value.map((question) => question.key)}
          strategy={verticalListSortingStrategy}
        >
          {value.map((question, index) => (
            <SortableItem key={question.key} id={question.key} hideWhileDragging>
              {(drag) => (
                <JudgingQuestionRow
                  question={question}
                  index={index}
                  count={value.length}
                  questionTypes={questionTypes}
                  dragHandle={
                    <DragHandle {...drag} label={t("dragToReorder")} disabled={disabled} />
                  }
                  disabled={disabled}
                  active={activeIndex === index}
                  onActivate={() => setActiveIndex(index)}
                  onDeactivate={() => setActiveIndex(null)}
                  onChange={(next) => update(index, next)}
                  onMove={(dir) => move(index, dir)}
                  onDuplicate={() => duplicate(index)}
                  onRemove={() => remove(index)}
                />
              )}
            </SortableItem>
          ))}
        </SortableContext>
        <div className="px-1 py-2">{addField}</div>
      </BuilderList>
      <SortableOverlay>
        {dragged && (
          <BuilderRowPreview
            icon={<QuestionIcon kind={dragged.kind} />}
            title={questionTitle(dragged, language)}
            meta={questionMeta(dragged, t)}
          />
        )}
      </SortableOverlay>
    </DndContext>
  );
}

function questionTitle(question: Question, language: Language): string {
  return question.label[language]?.trim() || question.label.en || question.key;
}

function questionMeta(question: Question, t: Translate): string {
  return [questionTypeLabel(question.kind, t), t(question.required ? "required" : "optional")]
    .filter(Boolean)
    .join(", ");
}

function JudgingQuestionRow({
  question,
  index,
  count,
  questionTypes,
  dragHandle,
  active,
  onActivate,
  onDeactivate,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
  disabled,
}: {
  question: Question;
  index: number;
  count: number;
  questionTypes: { kind: BuilderKind; label: string; description: string }[];
  dragHandle: React.ReactNode;
  active: boolean;
  onActivate: () => void;
  onDeactivate: () => void;
  onChange: (question: Question) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  disabled: boolean;
}) {
  const { t, language } = useLocale();
  const cardRef = useRef<HTMLDivElement>(null);
  const [keyDraft, setKeyDraft] = useState(question.key);
  const icon = <QuestionIcon kind={question.kind} />;
  const menu = (
    <BuilderRowMenu
      name={questionTitle(question, language)}
      index={index}
      count={count}
      disabled={disabled}
      onMove={onMove}
      onDuplicate={onDuplicate}
      onRemove={onRemove}
    />
  );

  if (!active) {
    return (
      <div ref={cardRef} data-builder-item="">
        <BuilderRow
          icon={icon}
          title={questionTitle(question, language)}
          meta={questionMeta(question, t)}
          dragHandle={dragHandle}
          menu={menu}
          disabled={disabled}
          onToggle={() => toggleInPlace(cardRef.current, onActivate)}
        />
      </div>
    );
  }

  const setLabel = (loc: (typeof LOCALES)[number], val: string) =>
    onChange({ ...question, label: { ...question.label, [loc]: val } });
  const setDescription = (loc: (typeof LOCALES)[number], val: string) =>
    onChange({
      ...question,
      description: { ...(question.description ?? EMPTY_I18N), [loc]: val },
    });

  return (
    <div ref={cardRef} data-builder-item="" className="bg-background @container rounded-surface">
      <BuilderRow
        open
        icon={icon}
        title={questionTypeLabel(question.kind, t)}
        meta=""
        dragHandle={dragHandle}
        menu={menu}
        onToggle={() => toggleInPlace(cardRef.current, onDeactivate)}
      />
      <div className="space-y-4 px-4 pb-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 @2xl:grid-cols-[minmax(0,1fr)_12rem_auto]">
          <div className="col-span-full space-y-(--space-related) @2xl:col-span-1">
            <Label htmlFor={`question-${index}-label`}>{t("labelField")} (EN)</Label>
            <Input
              id={`question-${index}-label`}
              value={question.label.en}
              onChange={(e) => setLabel("en", e.target.value)}
              disabled={disabled}
              className="text-base font-medium"
            />
          </div>
          <div className="space-y-(--space-related)">
            <Label htmlFor={`question-${index}-kind`}>{t("colType")}</Label>
            <Select
              value={question.kind}
              onValueChange={(kind) => onChange(retargetQuestion(question, kind as BuilderKind, t))}
              disabled={disabled}
            >
              <SelectTrigger id={`question-${index}-kind`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {questionTypes.map((type) => (
                  <SelectItem key={type.kind} value={type.kind}>
                    <span className="flex items-center gap-2">
                      <QuestionIcon kind={type.kind} />
                      {type.label}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-(--space-related)">
            <Label htmlFor={`required-${index}`}>{t("required")}</Label>
            <div className="flex items-center py-2">
              <Switch
                checked={question.required}
                onCheckedChange={(required) => onChange({ ...question, required })}
                id={`required-${index}`}
                disabled={disabled}
              />
            </div>
          </div>
        </div>

        <div className="space-y-(--space-related)">
          <Label htmlFor={`question-${index}-description`}>{t("descriptionLabel")} (EN)</Label>
          <Textarea
            id={`question-${index}-description`}
            value={question.description?.en ?? ""}
            onChange={(e) => setDescription("en", e.target.value)}
            disabled={disabled}
          />
        </div>

        <QuestionSettings
          question={question}
          onChange={onChange}
          idPrefix={`question-${index}`}
          disabled={disabled}
        />

        <details className="border-t pt-4">
          <summary className="cursor-pointer type-label">{t("translationsAndSettings")}</summary>
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {LOCALES.filter((loc) => loc !== "en").map((loc) => (
                <div key={loc} className="space-y-(--space-related)">
                  <Label htmlFor={`question-${index}-label-${loc}`}>
                    {t("labelField")} ({loc.toUpperCase()})
                  </Label>
                  <Input
                    id={`question-${index}-label-${loc}`}
                    value={question.label[loc]}
                    onChange={(e) => setLabel(loc, e.target.value)}
                    disabled={disabled}
                  />
                </div>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {LOCALES.filter((loc) => loc !== "en").map((loc) => (
                <div key={loc} className="space-y-(--space-related)">
                  <Label htmlFor={`question-${index}-description-${loc}`}>
                    {t("descriptionLabel")} ({loc.toUpperCase()})
                  </Label>
                  <Input
                    id={`question-${index}-description-${loc}`}
                    value={question.description?.[loc] ?? ""}
                    onChange={(e) => setDescription(loc, e.target.value)}
                    disabled={disabled}
                  />
                </div>
              ))}
            </div>
            <Field id={`question-${index}-key`} label={t("fieldKeyLabel")} hint={t("fieldKeyHint")}>
              <Input
                id={`question-${index}-key`}
                value={keyDraft}
                placeholder={t("fieldKeyPlaceholder")}
                onChange={(e) => setKeyDraft(slug(e.target.value))}
                // The key identifies the row, so changing it on every keystroke would drop the focus.
                onBlur={() => keyDraft !== question.key && onChange({ ...question, key: keyDraft })}
                disabled={disabled}
              />
            </Field>
          </div>
        </details>
      </div>
    </div>
  );
}

function QuestionSettings({
  question,
  onChange,
  idPrefix,
  disabled,
}: {
  question: Question;
  onChange: (question: Question) => void;
  idPrefix: string;
  disabled: boolean;
}) {
  const { t } = useLocale();
  if (question.kind === "scale") {
    return (
      <p className="text-muted-foreground text-sm">
        {t("judgesScoreScale", { min: question.min, max: question.max })}
      </p>
    );
  }
  if (question.kind === "integer" || question.kind === "float") {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${idPrefix}-minimum`} label={t("minimumLabel")}>
          <Input
            id={`${idPrefix}-minimum`}
            value={question.min ?? ""}
            placeholder={t("noLimitPlaceholder")}
            inputMode={question.kind === "integer" ? "numeric" : "decimal"}
            disabled={disabled}
            onChange={(event) => onChange(numberPatch(question, "min", event.target.value))}
          />
        </Field>
        <Field id={`${idPrefix}-maximum`} label={t("maximumLabel")}>
          <Input
            id={`${idPrefix}-maximum`}
            value={question.max ?? ""}
            placeholder={t("noLimitPlaceholder")}
            inputMode={question.kind === "integer" ? "numeric" : "decimal"}
            disabled={disabled}
            onChange={(event) => onChange(numberPatch(question, "max", event.target.value))}
          />
        </Field>
      </div>
    );
  }
  if (question.kind === "short_text" || question.kind === "long_text") {
    return (
      <Field id={`${idPrefix}-max-length`} label={t("maxLengthLabel")}>
        <Input
          id={`${idPrefix}-max-length`}
          value={question.maxLength}
          inputMode="numeric"
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...question, maxLength: Math.max(1, Number(event.target.value) || 1) })
          }
        />
      </Field>
    );
  }
  if (question.kind === "single_choice" || question.kind === "multi_choice") {
    return (
      <OptionsEditor
        options={question.options}
        primaryLocale="en"
        onChange={(options) =>
          onChange({
            ...question,
            options: options.map((option) => ({ ...option, value: slug(option.value) })),
          })
        }
        disabled={disabled}
        valueFollowsLabel={false}
        newOption={() => {
          const used = new Set(question.options.map((option) => option.value));
          let number = question.options.length + 1;
          while (used.has(`option_${number}`)) number += 1;
          return {
            value: `option_${number}`,
            label: { ...EMPTY_I18N, en: `Option ${number}` },
          };
        }}
      />
    );
  }
  return null;
}

export function MultilingualInput({
  label,
  value,
  onChange,
  textarea,
  optional,
  hint,
}: {
  label: string;
  hint?: React.ReactNode;
  value: I18nText;
  onChange: (value: I18nText) => void;
  textarea?: boolean;
  optional?: boolean;
}) {
  const { t, language } = useLocale();
  const [writingLanguage, setWritingLanguage] = useState<Language>(() =>
    value[language].trim()
      ? language
      : (LOCALES.find((locale) => value[locale].trim()) ?? language),
  );
  const Control = textarea ? Textarea : Input;
  const filled = new Set(LOCALES.filter((language) => Boolean(value[language].trim())));
  return (
    <div className="space-y-2">
      <div className="flex min-h-control items-center gap-2">
        <div className="flex items-center gap-1">
          <p className="type-label">
            {label}
            {optional ? t("optionalSuffix") : ""}
          </p>
          {hint}
        </div>
        <WritingLanguageMenu
          writing={writingLanguage}
          onWriting={setWritingLanguage}
          filled={filled}
        />
      </div>
      <Control
        value={value[writingLanguage]}
        placeholder={writingLanguage === "en" ? undefined : t("defaultsToEnglishPlaceholder")}
        aria-label={`${label} — ${t(languageKey(writingLanguage))}`}
        onChange={(event) => onChange({ ...value, [writingLanguage]: event.target.value })}
      />
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex min-h-5 items-center gap-(--space-related)">
        <Label htmlFor={id}>{label}</Label>
        {hint && <FieldHint text={hint} />}
      </div>
      {children}
    </div>
  );
}

function FieldHint({ text }: { text: string }) {
  const { t } = useLocale();
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <PlainButton
            type="button"
            aria-label={t("moreInformationAria")}
            className="button-interaction touch-target text-muted-foreground hover:text-foreground focus-visible:text-foreground inline-flex size-(--target-min) items-center justify-center rounded-full"
          >
            <QuestionMarkIcon className="size-3.5" aria-hidden="true" />
          </PlainButton>
        </TooltipTrigger>
        <TooltipContent className="max-w-60 text-pretty">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function QuestionIcon({ kind }: { kind: string }) {
  const className = "text-muted-foreground size-4";
  if (kind === "scale") return <SlidersHorizontalIcon aria-hidden="true" className={className} />;
  if (kind === "integer" || kind === "float")
    return <HashIcon aria-hidden="true" className={className} />;
  if (kind === "boolean") return <ToggleLeftIcon aria-hidden="true" className={className} />;
  if (kind === "single_choice") return <RadioButtonIcon aria-hidden="true" className={className} />;
  if (kind === "multi_choice") return <CheckSquareIcon aria-hidden="true" className={className} />;
  if (kind === "long_text") return <ListChecksIcon aria-hidden="true" className={className} />;
  return <TextTIcon aria-hidden="true" className={className} />;
}

function retargetQuestion(question: Question, kind: BuilderKind, t: Translate): Question {
  const next = defaultQuestion(kind, 0, t);
  return {
    ...next,
    key: question.key,
    label: question.label,
    description: question.description,
    required: question.required,
  };
}

function numberPatch<T extends Extract<Question, { kind: "integer" | "float" }>>(
  question: T,
  field: "min" | "max",
  value: string,
): T {
  const parsed = value === "" ? undefined : Number(value);
  return { ...question, [field]: Number.isFinite(parsed) ? parsed : undefined };
}
