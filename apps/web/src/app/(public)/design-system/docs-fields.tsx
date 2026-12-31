"use client";

import { isSimpleEmail } from "@hackos/shared/forms";
import type { AnswerValue, Question } from "@hackos/shared/questions";
import { ChatTextIcon } from "@phosphor-icons/react/dist/csr/ChatText";
import { useId, useState } from "react";
import { BuilderList, BuilderRow } from "@/components/common/builder-row";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { CountChip } from "@/components/common/count-chip";
import { DateTimeInput } from "@/components/common/datetime-input";
import { DragHandle } from "@/components/common/drag-handle";
import { EvaluationsTable } from "@/components/common/evaluations-table";
import { FileLink } from "@/components/common/file-link";
import { FileUploadField } from "@/components/common/file-upload-field";
import { ProjectImagesField } from "@/components/common/project-images-field";
import { PublicationFormFields } from "@/components/common/publication-form-fields";
import { QuestionField } from "@/components/common/question-field";
import { TemplateFieldAnswer } from "@/components/common/template-field-answer";
import { type FieldValue, TemplateFieldControl } from "@/components/common/template-field-control";
import { JudgingFormEditor } from "@/components/forms/judging-form-editor";
import { PrizeBuilder, TryJudgingForm } from "@/components/forms/questionnaire-builder";
import { CommandGroup } from "@/components/ui/command";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppForm } from "@/hooks/use-app-form";
import type { Prize, Visibility } from "@/lib/challenges";
import { type I18nText, type MessageKey, pickText, useLocale } from "@/lib/i18n";
import type { JudgingForm } from "@/lib/judging-form";
import { Field, Held } from "./doc-field";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { union } from "./doc-props";
import { PHOTOS } from "./sample-images";

const everywhere = (text: string): I18nText => ({ es: text, gl: text, en: text });

function FieldErrorDemo() {
  const { t } = useLocale();
  const [email, setEmail] = useState("ada@");
  const valid = isSimpleEmail(email);
  return (
    <Field label={t("email")} error={valid ? undefined : t("invalidEmail")}>
      {(field) => (
        <Input
          {...field}
          type="email"
          aria-invalid={!valid}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      )}
    </Field>
  );
}

function FieldErrorGuideline({ error }: { error: MessageKey }) {
  const { t } = useLocale();
  return (
    <Field label={t("email")} error={t(error)}>
      {(field) => <Input {...field} type="email" aria-invalid defaultValue="ada@" />}
    </Field>
  );
}

export const FIELD_ERROR_DOC: ComponentDoc = {
  purpose: "dsDocFieldErrorPurpose",
  usage: "dsDocFieldErrorUsage",
  accessibility: "dsDocFieldErrorA11y",
  playground: (values) => <FieldError>{String(values.children)}</FieldError>,
  preview: (
    <Preview>
      <FieldErrorDemo />
    </Preview>
  ),
  props: [
    {
      ...requiredProp("children", "ReactNode", "dsPropFieldErrorChildren"),
      sample: "invalidEmail",
    },
    prop("id", "string", "dsPropFieldErrorId"),
    prop("slot", "string", "dsPropFieldErrorSlot"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocFieldErrorDo1", demo: <FieldErrorGuideline error="invalidEmail" /> },
      dont: {
        text: "dsDocFieldErrorDont1",
        demo: <FieldErrorGuideline error="designSystemSampleVagueError" />,
      },
    },
  ],
  related: ["hint", "input", "form", "form-rows", "contextual-error"],
};

function HintDemo({ text = "designSystemSampleEmailHint" }: { text?: MessageKey }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="w-full max-w-sm space-y-2">
      <Label htmlFor={id}>{t("email")}</Label>
      <Input id={id} type="email" aria-describedby={`${id}-hint`} />
      <Hint id={`${id}-hint`}>{t(text)}</Hint>
    </div>
  );
}

export const HINT_DOC: ComponentDoc = {
  purpose: "dsDocHintPurpose",
  usage: "dsDocHintUsage",
  accessibility: "dsDocHintA11y",
  preview: (
    <Preview>
      <HintDemo />
    </Preview>
  ),
  props: [
    prop("children", "ReactNode", "dsPropHintChildren"),
    prop("id", "string", "dsPropHintId"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocHintDo1", demo: <HintDemo /> },
      dont: { text: "dsDocHintDont1", demo: <HintDemo text="dsSampleHintEcho" /> },
    },
  ],
  related: ["field-error", "label", "form-rows", "form"],
};

const ROOMS = [
  ["1.1", 120],
  ["1.2", 60],
  ["2.1", 45],
  ["2.4", 30],
] as const;

type ShellProps = React.ComponentProps<typeof ComboboxShell>;

function RoomCombobox({
  options = ROOMS,
  capacity = false,
  initial = null,
  ...props
}: {
  options?: readonly (typeof ROOMS)[number][];
  capacity?: boolean;
  initial?: string | null;
} & Partial<ShellProps>) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState(initial);
  const people = ROOMS.find(([name]) => name === room)?.[1];
  return (
    <ComboboxShell
      open={open}
      onOpenChange={setOpen}
      label={room && `${t("roomLabel")} ${room}`}
      current={room}
      placeholder={t("selectPlaceholder")}
      searchPlaceholder={t("genericSearchPlaceholder")}
      empty={t("noResultsLabel")}
      clientFilter
      adornment={capacity && people ? <CountChip>{people}</CountChip> : undefined}
      {...props}
    >
      <CommandGroup>
        {options.map(([name]) => (
          <ComboboxItem
            key={name}
            value={name}
            onSelect={() => {
              setRoom(name);
              setOpen(false);
            }}
          >
            {`${t("roomLabel")} ${name}`}
          </ComboboxItem>
        ))}
      </CommandGroup>
    </ComboboxShell>
  );
}

function RoomField(props: React.ComponentProps<typeof RoomCombobox>) {
  const { t } = useLocale();
  return <Field label={t("roomLabel")}>{({ id }) => <RoomCombobox id={id} {...props} />}</Field>;
}

function FailingRoomField() {
  const { t } = useLocale();
  const [failed, setFailed] = useState(true);
  return (
    <RoomField
      options={failed ? [] : ROOMS}
      error={failed ? t("designSystemSampleLoadError") : undefined}
      onRetry={() => setFailed(false)}
    />
  );
}

function CountedRoomField() {
  const { t } = useLocale();
  return <RoomField initial="2.1" label={t("librarySelected", { count: 1 })} />;
}

export const COMBOBOX_SHELL_DOC: ComponentDoc = {
  purpose: "dsDocComboboxShellPurpose",
  usage: "dsDocComboboxShellUsage",
  accessibility: "dsDocComboboxShellA11y",
  playground: (values) => (
    <RoomField
      placeholder={String(values.placeholder)}
      aria-invalid={values["aria-invalid"] === true}
      disabled={values.disabled === true}
    />
  ),
  preview: (
    <Preview>
      <RoomField />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="adornment">
        <RoomField capacity initial="1.1" />
      </MatrixRow>
      <MatrixRow label="searchable={false}">
        <RoomField searchable={false} />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="loading">
        <RoomField loading options={[]} />
      </MatrixRow>
      <MatrixRow label="error, onRetry">
        <FailingRoomField />
      </MatrixRow>
      <MatrixRow label="empty">
        <RoomField options={[]} />
      </MatrixRow>
      <MatrixRow label="aria-invalid">
        <RoomField aria-invalid />
      </MatrixRow>
      <MatrixRow label="disabled">
        <RoomField initial="1.1" disabled />
      </MatrixRow>
    </Preview>
  ),
  props: [
    { ...requiredProp("open", "boolean", "dsPropComboboxShellOpen"), fixed: true },
    requiredProp("onOpenChange", "(open: boolean) => void", "dsPropComboboxShellOpenChange"),
    requiredProp("label", "ReactNode | null", "dsPropComboboxShellLabel"),
    {
      ...requiredProp("placeholder", "string", "dsPropPickerPlaceholder"),
      sample: "selectPlaceholder",
    },
    requiredProp("searchPlaceholder", "string", "dsPropPickerSearchPlaceholder"),
    requiredProp("children", "ReactNode", "dsPropComboboxShellChildren"),
    { ...requiredProp("current", "string | null", "dsPropComboboxShellCurrent"), fixed: true },
    prop("query / onQueryChange", "string / (query: string) => void", "dsPropComboboxShellQuery"),
    { ...booleanProp("clientFilter", "dsPropComboboxShellFilter"), fixed: true },
    { ...prop("searchable", "boolean", "dsPropComboboxShellSearchable", "true"), fixed: true },
    prop("adornment", "ReactNode", "dsPropComboboxShellAdornment"),
    { ...booleanProp("loading", "dsPropComboboxShellLoading"), fixed: true },
    prop("loadingText", "string", "dsPropComboboxShellLoadingText"),
    prop("error", "ReactNode", "dsPropComboboxShellError"),
    prop("onRetry", "() => void", "dsPropComboboxShellRetry"),
    prop("empty", "ReactNode", "dsPropPickerEmpty"),
    prop(
      "renderTrigger",
      "(props: ComboboxTriggerProps) => ReactNode",
      "dsPropComboboxShellTrigger",
    ),
    { ...booleanProp("attached", "dsPropSelectAttached"), fixed: true },
    booleanProp("aria-invalid", "dsPropInvalid"),
    { ...booleanProp("aria-required", "dsPropComboboxShellRequired"), fixed: true },
    booleanProp("disabled", "dsPropDisabled"),
    prop("onBlur", "() => void", "dsPropPickerBlur"),
    prop("id", "string", "dsPropFieldId"),
    prop("aria-label", "string", "dsPropPickerAriaLabel"),
    prop("aria-labelledby / aria-describedby", "string", "dsPropFieldAria"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleComboboxChosen",
      do: { text: "dsRuleComboboxChosenDo", demo: <RoomField initial="2.1" /> },
      dont: { text: "dsRuleComboboxChosenDont", demo: <CountedRoomField /> },
    },
    {
      rule: "dsRuleComboboxCurrent",
      why: "dsRuleComboboxCurrentWhy",
      do: { text: "dsRuleComboboxCurrentDo", demo: <RoomField initial="2.4" /> },
      dont: {
        text: "dsRuleComboboxCurrentDont",
        demo: <RoomField initial="2.4" current={null} />,
      },
    },
  ],
  related: ["entity-combobox", "user-picker", "timezone-picker", "multi-select", "command"],
};

type TemplateField = React.ComponentProps<typeof TemplateFieldControl>["field"];

function TemplateSample({
  kind,
  label,
  initial,
  required = false,
  help,
  hideHelpText,
  options,
  error,
  disabled,
  scope = "kind",
  field,
}: {
  kind: string;
  label: MessageKey;
  initial?: FieldValue;
  required?: boolean;
  help?: MessageKey;
  hideHelpText?: boolean;
  options?: readonly MessageKey[];
  error?: MessageKey;
  disabled?: boolean;
  /** Field ids derive from the key, so each example needs its own. */
  scope?: string;
  field?: Partial<TemplateField>;
}) {
  const { t, language } = useLocale();
  return (
    <div className="w-full min-w-0 max-w-sm">
      <Held initial={initial}>
        {(value, setValue) => (
          <TemplateFieldControl
            field={{
              key: `${scope}-${kind}`,
              kind,
              label: everywhere(t(label)),
              required,
              help_text: help && everywhere(t(help)),
              options: options?.map((option) => ({ value: option, label: everywhere(t(option)) })),
              ...field,
            }}
            lang={language}
            value={value}
            onChange={setValue}
            error={error && t(error)}
            disabled={disabled}
            hideHelpText={hideHelpText}
          />
        )}
      </Held>
    </div>
  );
}

const ROLE_OPTIONS = [
  "helpDeskRoleMentor",
  "judgeFallback",
  "roleSponsor",
  "designSystemSampleVolunteer",
] as const;

function TemplateKinds() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      <MatrixRow label="text">
        <TemplateSample kind="text" label="name" initial="Ada Lovelace" />
      </MatrixRow>
      <MatrixRow label="textarea">
        <TemplateSample
          kind="textarea"
          label="notesLabel"
          initial={t("designSystemSampleNote")}
          field={{ validation: { max_length: 280 } }}
        />
      </MatrixRow>
      <MatrixRow label="select">
        <TemplateSample kind="select" label="colRole" options={ROLE_OPTIONS} />
      </MatrixRow>
      <MatrixRow label="multiselect">
        <TemplateSample
          kind="multiselect"
          label="colRole"
          options={ROLE_OPTIONS}
          initial={["judgeFallback"]}
        />
      </MatrixRow>
      <MatrixRow label="checkbox">
        <TemplateSample kind="checkbox" label="designSystemSampleCheckbox" initial />
      </MatrixRow>
      <MatrixRow label="date">
        <TemplateSample kind="date" label="fieldKindDate" initial="2027-02-12" />
      </MatrixRow>
      <MatrixRow label="phone">
        <TemplateSample kind="phone" label="designSystemSamplePhone" initial="+34 600 11 12 22" />
      </MatrixRow>
      <MatrixRow label="birth_year">
        <TemplateSample kind="birth_year" label="fieldKindBirthYear" />
      </MatrixRow>
      <MatrixRow label="number">
        <TemplateSample kind="number" label="designSystemSampleUnits" initial={3} />
      </MatrixRow>
    </Preview>
  );
}

const KIND_LABELS = {
  text: "name",
  textarea: "notesLabel",
  select: "colRole",
  multiselect: "colRole",
  checkbox: "designSystemSampleCheckbox",
  date: "fieldKindDate",
  number: "designSystemSampleUnits",
} as const satisfies Record<string, MessageKey>;
const KINDS = Object.keys(KIND_LABELS) as (keyof typeof KIND_LABELS)[];

function TemplatePlayground({ values }: { values: PlaygroundValues }) {
  const kind = values["field.kind"] as keyof typeof KIND_LABELS;
  return (
    <TemplateSample
      key={kind}
      scope="playground"
      kind={kind}
      label={KIND_LABELS[kind]}
      options={kind.endsWith("select") ? ROLE_OPTIONS : undefined}
      help="dsSampleFieldHelp"
      hideHelpText={values.hideHelpText === true}
      disabled={values.disabled === true}
    />
  );
}

function ReadAnswer() {
  const { t, language } = useLocale();
  return (
    <dl>
      <TemplateFieldAnswer
        field={{ key: "answer", kind: "text", label: everywhere(t("name")), required: true }}
        value="Ada Lovelace"
        lang={language}
      />
    </dl>
  );
}

export const TEMPLATE_FIELD_DOC: ComponentDoc = {
  purpose: "dsDocTemplateFieldPurpose",
  usage: "dsDocTemplateFieldUsage",
  accessibility: "dsDocTemplateFieldA11y",
  playground: (values) => <TemplatePlayground values={values} />,
  preview: (
    <Preview className="block space-y-6">
      <TemplateSample
        scope="preview"
        kind="text"
        label="name"
        required
        help="designSystemSampleNameHelp"
      />
      <TemplateSample scope="preview" kind="select" label="colRole" options={ROLE_OPTIONS} />
    </Preview>
  ),
  variants: <TemplateKinds />,
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="required">
        <TemplateSample scope="required" kind="text" label="name" required />
      </MatrixRow>
      <MatrixRow label="error">
        <TemplateSample
          scope="error"
          kind="text"
          label="name"
          required
          error="designSystemSampleError"
        />
      </MatrixRow>
      <MatrixRow label="disabled">
        <TemplateSample scope="disabled" kind="text" label="name" initial="Ada Lovelace" disabled />
      </MatrixRow>
      <MatrixRow label="disabled, URL">
        <TemplateSample
          scope="url"
          kind="text"
          label="websiteLabel"
          initial="https://example.com"
          disabled
          field={{ validation: { text_condition: "url" } }}
        />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp(
      "field",
      "{ key, label, kind, required, options?, help_text?, placeholder?, validation?, … }",
      "dsPropTemplateField",
    ),
    { ...prop("field.kind", union(KINDS), "dsPropTemplateFieldKind"), values: KINDS },
    requiredProp("value", "FieldValue", "dsPropTemplateFieldValue"),
    prop("onChange", "(value: FieldValue) => void", "dsPropSelectOnvaluechange"),
    requiredProp("lang", '"es" | "gl" | "en"', "dsPropTemplateFieldLang"),
    prop("error", "string", "dsPropTemplateFieldError"),
    booleanProp("disabled", "dsPropDisabled"),
    booleanProp("hideHelpText", "dsPropTemplateFieldHideHelp"),
    prop("onBlur", "(value: FieldValue) => void", "dsPropPickerBlur"),
    prop("applicationId", "number", "dsPropTemplateFieldApplication"),
    prop("uploadPath", "string", "dsPropUploadPath"),
    prop("downloadUrl", "string", "dsPropUploadDownload"),
    prop("responseId", "number", "dsPropUploadResponse"),
    prop("files", "ProjectImageFile[]", "dsPropTemplateFieldFiles", "[]"),
    prop(
      "sharedWithSponsors / onSharedWithSponsorsChange",
      "boolean / (value: boolean) => void",
      "dsPropTemplateFieldShared",
    ),
    prop("onExternalLinkClick", "() => void", "dsPropTemplateFieldLinkClick"),
  ],
  guidelines: [
    {
      rule: "dsRuleTemplateFieldRead",
      why: "dsRuleTemplateFieldReadWhy",
      do: { text: "dsRuleTemplateFieldReadDo", demo: <ReadAnswer /> },
      dont: {
        text: "dsRuleTemplateFieldReadDont",
        demo: (
          <TemplateSample
            scope="read"
            kind="text"
            label="name"
            initial="Ada Lovelace"
            required
            disabled
          />
        ),
      },
    },
    {
      rule: "dsRuleTemplateRequired",
      why: "dsRuleTemplateRequiredWhy",
      do: {
        text: "dsRuleTemplateRequiredDo",
        demo: <TemplateSample scope="do" kind="text" label="name" required />,
      },
      dont: {
        text: "dsRuleTemplateRequiredDont",
        demo: <TemplateSample scope="dont" kind="text" label="dsSampleNameRequired" />,
      },
    },
  ],
  related: ["question-field", "file-upload-field", "form-rows", "multi-select", "datetime-input"],
};

function QuestionSample({
  question,
  initial,
  ...props
}: {
  question: Question;
  initial?: AnswerValue;
} & Partial<Pick<React.ComponentProps<typeof QuestionField>, "disabled" | "framed" | "aside">>) {
  return (
    <div className="w-full min-w-0 max-w-lg">
      <Held initial={initial}>
        {(value, setValue) => (
          <QuestionField
            question={question}
            value={value}
            onChange={setValue}
            disabled={false}
            {...props}
          />
        )}
      </Held>
    </div>
  );
}

function useQuestions() {
  const { t } = useLocale();
  const base = (key: string, label: MessageKey, required = false) => ({
    key,
    label: everywhere(t(label)),
    required,
  });
  const options = ROLE_OPTIONS.map((option) => ({ value: option, label: everywhere(t(option)) }));
  return {
    scale: {
      ...base("scale", "judgingDemoCriterionInnovation", true),
      kind: "scale",
      min: 0,
      max: 10,
    },
    integer: { ...base("integer", "designSystemSampleUnits"), kind: "integer", min: 0 },
    float: { ...base("float", "judgingDemoCriterionExecution"), kind: "float", min: 0, max: 10 },
    boolean: { ...base("boolean", "judgingDemoCriterionWorks"), kind: "boolean" },
    single_choice: { ...base("single_choice", "colRole"), kind: "single_choice", options },
    multi_choice: {
      ...base("multi_choice", "designSystemSampleRecipients"),
      kind: "multi_choice",
      options,
    },
    short_text: { ...base("short_text", "titleLabel"), kind: "short_text", maxLength: 280 },
    long_text: {
      ...base("long_text", "judgingDemoCriterionFeedback"),
      kind: "long_text",
      maxLength: 5000,
    },
  } satisfies { [Kind in Question["kind"]]: Extract<Question, { kind: Kind }> };
}

const ANSWERS: Record<Question["kind"], AnswerValue> = {
  scale: 7,
  integer: 3,
  float: 7.5,
  boolean: true,
  single_choice: "helpDeskRoleMentor",
  multi_choice: ["judgeFallback"],
  short_text: "GreenRoutes",
  long_text: "",
};

function QuestionKinds() {
  const questions = useQuestions();
  return (
    <Preview className="block space-y-6">
      {Object.values(questions).map((question) => (
        <MatrixRow key={question.kind} label={question.kind}>
          <QuestionSample question={question} initial={ANSWERS[question.kind]} />
        </MatrixRow>
      ))}
    </Preview>
  );
}

function QuestionPreview() {
  const { t } = useLocale();
  const { scale, long_text } = useQuestions();
  return (
    <Preview className="block space-y-4">
      <QuestionSample
        question={{ ...scale, description: everywhere(t("designSystemSampleScaleHelp")) }}
      />
      <QuestionSample question={long_text} />
    </Preview>
  );
}

function QuestionStates() {
  const { t } = useLocale();
  const { scale, short_text } = useQuestions();
  return (
    <Preview className="block space-y-6">
      <MatrixRow label="required">
        <QuestionSample question={{ ...short_text, required: true }} />
      </MatrixRow>
      <MatrixRow label="disabled">
        <QuestionSample question={scale} initial={7} disabled />
      </MatrixRow>
      <MatrixRow label="aside">
        <QuestionSample question={scale} initial={7} aside={t("shareOfTotal", { share: 40 })} />
      </MatrixRow>
    </Preview>
  );
}

function QuestionPlayground({ values }: { values: PlaygroundValues }) {
  const { short_text } = useQuestions();
  return (
    <QuestionSample
      question={short_text}
      initial="GreenRoutes"
      disabled={values.disabled === true}
      framed={values.framed === true}
      aside={String(values.aside)}
    />
  );
}

function ScaleQuestion({ explained }: { explained: boolean }) {
  const { t } = useLocale();
  const { scale } = useQuestions();
  return (
    <QuestionSample
      question={
        explained ? { ...scale, description: everywhere(t("designSystemSampleScaleHelp")) } : scale
      }
    />
  );
}

export const QUESTION_FIELD_DOC: ComponentDoc = {
  purpose: "dsDocQuestionFieldPurpose",
  usage: "dsDocQuestionFieldUsage",
  accessibility: "dsDocQuestionFieldA11y",
  playground: (values) => <QuestionPlayground values={values} />,
  preview: <QuestionPreview />,
  variants: <QuestionKinds />,
  states: <QuestionStates />,
  props: [
    requiredProp("question", "Question", "dsPropQuestionField"),
    requiredProp("value", "AnswerValue | undefined", "dsPropQuestionFieldValue"),
    requiredProp("onChange", "(value: AnswerValue) => void", "dsPropSelectOnvaluechange"),
    {
      name: "disabled",
      type: "boolean",
      description: "dsPropDisabled",
      required: true,
    },
    {
      name: "aside",
      type: "ReactNode",
      sample: "designSystemSampleShare",
      description: "dsPropQuestionFieldAside",
    },
    prop("error", "string", "dsPropQuestionFieldError"),
    prop("framed", "boolean", "dsPropQuestionFieldFramed", "true"),
  ],
  guidelines: [
    {
      rule: "dsRuleQuestionScale",
      why: "dsRuleQuestionScaleWhy",
      do: { text: "dsRuleQuestionScaleDo", demo: <ScaleQuestion explained /> },
      dont: { text: "dsRuleQuestionScaleDont", demo: <ScaleQuestion explained={false} /> },
    },
  ],
  related: ["judging-form-editor", "evaluations-table", "scale-buttons", "template-field-control"],
};

function useJudgingForm(weighted = true): JudgingForm {
  const { scale, float, long_text } = useQuestions();
  const weights = weighted ? [60, 40] : [];
  return {
    scoring: "each_judge",
    questions: [
      { ...scale, weight: weights[0] },
      { ...float, required: true, weight: weights[1] },
      long_text,
    ],
  };
}

function FormEditorDemo({
  form,
  ...props
}: {
  form?: JudgingForm;
  started?: boolean;
  disabled?: boolean;
}) {
  const weighted = useJudgingForm();
  return (
    <Held initial={form ?? weighted}>
      {(value, setValue) => (
        <div className="w-full min-w-0">
          <JudgingFormEditor value={value} onChange={setValue} {...props} />
        </div>
      )}
    </Held>
  );
}

const QUEUE_ONLY: JudgingForm = { questions: [], scoring: "none" };
const NOTES_ONLY: JudgingForm = { questions: [], scoring: "each_judge" };

/** Without a range nobody knows what a 7 is worth. */
function RangeDemo({ bounded }: { bounded: boolean }) {
  const { integer, scale } = useQuestions();
  return (
    <FormEditorDemo
      form={{
        scoring: "each_judge",
        questions: [bounded ? scale : { ...integer, min: undefined, required: true }],
      }}
    />
  );
}

export const JUDGING_FORM_EDITOR_DOC: ComponentDoc = {
  purpose: "dsDocJudgingFormPurpose",
  usage: "dsDocJudgingFormUsage",
  accessibility: "dsDocJudgingFormA11y",
  playground: (values) => (
    <FormEditorDemo started={values.started === true} disabled={values.disabled === true} />
  ),
  preview: (
    <Preview className="block">
      <FormEditorDemo />
    </Preview>
  ),
  variantNotes: [{ label: "TryJudgingForm", text: "dsVariantBuilderTry" }],
  variants: (
    <Preview className="block space-y-8">
      <MatrixRow label='scoring: "none"'>
        <FormEditorDemo form={QUEUE_ONLY} />
      </MatrixRow>
      <MatrixRow label="questions: []">
        <FormEditorDemo form={NOTES_ONLY} />
      </MatrixRow>
      <MatrixRow label="TryJudgingForm">
        <TryDemo />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block space-y-8">
      <MatrixRow label="started">
        <FormEditorDemo started />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("value", "{ questions: Question[]; scoring: ScoringMode }", "dsPropJudgingForm"),
    requiredProp("onChange", "(value: JudgingForm) => void", "dsPropSelectOnvaluechange"),
    booleanProp("started", "dsPropJudgingFormStarted"),
    booleanProp("disabled", "dsPropDisabled"),
  ],
  guidelines: [
    {
      rule: "dsRuleJudgingFormRange",
      why: "dsRuleJudgingFormRangeWhy",
      do: { text: "dsRuleJudgingFormRangeDo", demo: <RangeDemo bounded /> },
      dont: { text: "dsRuleJudgingFormRangeDont", demo: <RangeDemo bounded={false} /> },
    },
  ],
  related: ["question-field", "evaluations-table", "radio-group", "builder-row"],
};

function TryDemo() {
  const { t } = useLocale();
  const { questions } = useJudgingForm();
  return <TryJudgingForm title={t("designSystemSampleRoom")} questions={questions} />;
}

const SHEETS = [
  { key: 1, name: "Ada Lovelace", scores: { scale: 8, float: 7.5 }, total: 78 },
  { key: 2, name: "Grace Hopper", scores: { scale: 6 }, total: null },
];

function EvaluationsDemo({ result = false }: { result?: boolean }) {
  const { t } = useLocale();
  const { questions } = useJudgingForm();
  const sheets = SHEETS.map((sheet) => ({
    ...sheet,
    notes: sheet.key === 1 ? t("designSystemSampleScaleHelp") : null,
  }));
  return (
    <div className="w-full min-w-0">
      <EvaluationsTable
        questions={questions.slice(0, 2)}
        evaluations={
          result
            ? [{ ...SHEETS[0], key: "result", name: t("reviewResult"), notes: null }, ...sheets]
            : sheets
        }
      />
    </div>
  );
}

/** A blank drawn as a zero drags the team down. */
function BlankAsZero() {
  const { questions } = useJudgingForm();
  return (
    <div className="w-full min-w-0">
      <EvaluationsTable
        questions={questions.slice(0, 2)}
        evaluations={SHEETS.map((sheet) => ({
          ...sheet,
          scores: { float: 0, ...sheet.scores },
          total: sheet.total ?? 36,
          notes: null,
        }))}
      />
    </div>
  );
}

export const EVALUATIONS_TABLE_DOC: ComponentDoc = {
  purpose: "dsDocEvaluationsPurpose",
  usage: "dsDocEvaluationsUsage",
  accessibility: "dsDocEvaluationsA11y",
  preview: (
    <Preview>
      <EvaluationsDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label={'key: "result"'}>
        <EvaluationsDemo result />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("questions", "Question[]", "dsPropEvaluationsQuestions"),
    requiredProp("evaluations", "EvaluationColumn[]", "dsPropEvaluationsColumns"),
    prop("evaluations[].action", "ReactNode", "dsPropEvaluationsAction"),
    requiredProp("evaluations[].scores", "Record<string, unknown>", "dsPropEvaluationsScores"),
    requiredProp("evaluations[].total", "number | null", "dsPropEvaluationsTotal"),
    requiredProp("evaluations[].notes", "string | null", "dsPropEvaluationsNotes"),
  ],
  guidelines: [
    {
      rule: "dsRuleEvaluationsBlank",
      why: "dsRuleEvaluationsBlankWhy",
      do: { text: "dsRuleEvaluationsBlankDo", demo: <EvaluationsDemo /> },
      dont: { text: "dsRuleEvaluationsBlankDont", demo: <BlankAsZero /> },
    },
  ],
  related: ["question-field", "judging-form-editor", "data-table"],
};

function PrizeDemo() {
  return (
    <div className="w-full min-w-0">
      <Held<Prize[]> initial={[{ name: "Raspberry Pi 5", link: "https://example.com" }]}>
        {(value, setValue) => <PrizeBuilder value={value} onChange={setValue} />}
      </Held>
    </div>
  );
}

function RowPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Held key={String(values.open)} initial={values.open === true}>
      {(open, setOpen) => (
        <BuilderList className="w-full">
          <BuilderRow
            icon={<ChatTextIcon aria-hidden="true" className="size-5" />}
            title={String(values.title)}
            meta={String(values.meta)}
            dragHandle={<DragHandle label={t("dragToReorder")} disabled />}
            disabled={values.disabled === true}
            open={open}
            onToggle={() => setOpen(!open)}
          />
        </BuilderList>
      )}
    </Held>
  );
}

function ClosedRows({ titled }: { titled: boolean }) {
  const { t, language } = useLocale();
  const { short_text, long_text } = useQuestions();
  return (
    <BuilderList className="w-full">
      {[short_text, long_text].map((question, index) => (
        <BuilderRow
          key={question.kind}
          icon={<ChatTextIcon aria-hidden="true" className="size-5" />}
          title={
            titled
              ? pickText(question.label, language)
              : t("designSystemSampleQuestionNumber", { n: index + 1 })
          }
          meta={t(question.kind === "long_text" ? "fieldKindTextarea" : "fieldKindText")}
          dragHandle={<DragHandle label={t("dragToReorder")} disabled />}
        />
      ))}
    </BuilderList>
  );
}

export const BUILDER_ROW_DOC: ComponentDoc = {
  purpose: "dsDocBuilderRowPurpose",
  usage: "dsDocBuilderRowUsage",
  accessibility: "dsDocBuilderRowA11y",
  playground: (values) => <RowPlayground values={values} />,
  preview: (
    <Preview>
      <ClosedRows titled />
    </Preview>
  ),
  variantNotes: [{ label: "PrizeBuilder", text: "dsVariantBuilderPrize" }],
  variants: (
    <Preview className="block">
      <MatrixRow label="PrizeBuilder">
        <PrizeDemo />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("icon", "ReactNode", "dsPropBuilderRowIcon"),
    { ...requiredProp("title", "string", "dsPropBuilderRowTitle"), sample: "titleLabel" },
    { ...requiredProp("meta", "string", "dsPropBuilderRowMeta"), sample: "fieldKindText" },
    requiredProp("dragHandle", "ReactNode", "dsPropBuilderRowHandle"),
    prop("menu", "ReactNode", "dsPropBuilderRowMenu"),
    booleanProp("open", "dsPropBuilderRowOpen"),
    prop("onToggle", "() => void", "dsPropBuilderRowToggle"),
    booleanProp("disabled", "dsPropDisabled"),
    requiredProp("BuilderRowMenu name", "string", "dsPropBuilderMenuName"),
    requiredProp("BuilderRowMenu index / count", "number", "dsPropBuilderMenuIndex"),
    requiredProp("BuilderRowMenu onMove", "(dir: -1 | 1) => void", "dsPropBuilderMenuMove"),
    prop("BuilderRowMenu onRemove", "() => void", "dsPropBuilderMenuRemove"),
    prop("BuilderRowMenu removeLabel", "string", "dsPropBuilderMenuRemoveLabel"),
    prop("BuilderRowMenu onDuplicate", "() => void", "dsPropBuilderMenuDuplicate"),
    { ...booleanProp("BuilderRowMenu disabled", "dsPropDisabled"), fixed: true },
    prop("BuilderRowMenu children", "ReactNode", "dsPropBuilderMenuChildren"),
  ],
  guidelines: [
    {
      rule: "dsRuleBuilderTitle",
      why: "dsRuleBuilderTitleWhy",
      do: { text: "dsRuleBuilderTitleDo", demo: <ClosedRows titled /> },
      dont: { text: "dsRuleBuilderTitleDont", demo: <ClosedRows titled={false} /> },
    },
  ],
  related: ["judging-form-editor", "sortable-item", "more-menu", "multilingual-input"],
};

function PublicationDemo({ id, initial }: { id: string; initial: "visible" | "scheduled" }) {
  const scheduledAtStart = initial === "scheduled";
  const form = useAppForm<{ visibility: Visibility; availableFrom: string }>({
    defaultValues: {
      visibility: scheduledAtStart ? "hidden" : "visible",
      availableFrom: scheduledAtStart ? "2027-02-12T10:00" : "",
    },
  });
  const [scheduled, setScheduled] = useState(scheduledAtStart);
  return (
    <div className="w-full max-w-sm">
      <PublicationFormFields
        id={id}
        form={form}
        scheduled={scheduled}
        setScheduled={setScheduled}
      />
    </div>
  );
}

function SeparatePublishDate() {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-3">
      <Field label={t("colVisibility")}>
        {({ id }) => (
          <Select defaultValue="visible">
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="visible">{t("visibleLabel")}</SelectItem>
              <SelectItem value="hidden">{t("hiddenOption")}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("publishAtLabel")}>
        {(field) => (
          <Held initial="2027-02-12T10:00">
            {(value, setValue) => <DateTimeInput {...field} value={value} onChange={setValue} />}
          </Held>
        )}
      </Field>
    </div>
  );
}

export const PUBLICATION_FIELDS_DOC: ComponentDoc = {
  purpose: "dsDocPublicationFieldsPurpose",
  usage: "dsDocPublicationFieldsUsage",
  accessibility: "dsDocPublicationFieldsA11y",
  preview: (
    <Preview>
      <PublicationDemo id="ds-publication" initial="visible" />
    </Preview>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label="scheduled">
        <PublicationDemo id="ds-publication-scheduled" initial="scheduled" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("id", "string", "dsPropPublicationFieldsId"),
    requiredProp(
      "form",
      "UseFormReturn<{ visibility: Visibility; availableFrom: string }>",
      "dsPropPublicationFieldsForm",
    ),
    requiredProp("scheduled", "boolean", "dsPropPublicationFieldsScheduled"),
    requiredProp(
      "setScheduled",
      "(scheduled: boolean) => void",
      "dsPropPublicationFieldsSetScheduled",
    ),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocPublicationFieldsDo1",
        demo: <PublicationDemo id="ds-publication-do" initial="scheduled" />,
      },
      dont: { text: "dsDocPublicationFieldsDont1", demo: <SeparatePublishDate /> },
    },
  ],
  related: ["form", "select", "datetime-input", "status-badge"],
};

const SAMPLE_UPLOAD = "/api/uploads/sample";

function UploadDemo({
  initial = "",
  maxSizeMb = 5,
  unlimited = false,
  ...state
}: {
  initial?: string;
  maxSizeMb?: number;
  /** Says nothing of its own about the file it accepts. */
  unlimited?: boolean;
  disabled?: boolean;
  "aria-invalid"?: boolean;
}) {
  const { t } = useLocale();
  return (
    <Field label={t("publicProfileCv")}>
      {(field) => (
        <Held initial={initial}>
          {(value, setValue) => (
            <FileUploadField
              {...field}
              uploadPath={SAMPLE_UPLOAD}
              downloadUrl="https://example.com/"
              fieldKey="cv"
              aria-label={t("chooseFileForField", { field: t("publicProfileCv") })}
              value={value}
              onChange={setValue}
              allowedTypes={unlimited ? undefined : [".pdf"]}
              maxSizeMb={unlimited ? undefined : maxSizeMb}
              {...state}
            />
          )}
        </Held>
      )}
    </Field>
  );
}

function ImagesDemo() {
  const { t } = useLocale();
  return (
    <Field label={t("fieldKindImages")} className="max-w-lg">
      {(field) => (
        <Held initial={PHOTOS.map((photo) => photo.objectKey)}>
          {(value, setValue) => (
            <ProjectImagesField
              {...field}
              uploadPath={SAMPLE_UPLOAD}
              files={PHOTOS}
              value={value}
              onChange={setValue}
            />
          )}
        </Held>
      )}
    </Field>
  );
}

export const FILE_UPLOAD_DOC: ComponentDoc = {
  purpose: "dsDocFileUploadPurpose",
  usage: "dsDocFileUploadUsage",
  accessibility: "dsDocFileUploadA11y",
  playground: (values) => (
    <UploadDemo
      maxSizeMb={Number(values.maxSizeMb)}
      aria-invalid={values["aria-invalid"] === true}
      disabled={values.disabled === true}
    />
  ),
  preview: (
    <Preview>
      <UploadDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="ProjectImagesField">
        <ImagesDemo />
      </MatrixRow>
      <MatrixRow label="FileLink">
        <FileLink value="https://example.com/" />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="empty">
        <UploadDemo />
      </MatrixRow>
      <MatrixRow label="value">
        <UploadDemo initial="cv-ada-lovelace.pdf" />
      </MatrixRow>
      <MatrixRow label="disabled">
        <UploadDemo disabled />
      </MatrixRow>
      <MatrixRow label="disabled, value">
        <UploadDemo initial="cv-ada-lovelace.pdf" disabled />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("value", "string", "dsPropUploadValue"),
    requiredProp("onChange", "(key: string) => void", "dsPropUploadChange"),
    requiredProp("fieldKey", "string", "dsPropUploadFieldKey"),
    prop("applicationId", "number", "dsPropUploadApplication"),
    prop("uploadPath", "string", "dsPropUploadPath"),
    prop("responseId", "number", "dsPropUploadResponse"),
    prop("downloadUrl", "string", "dsPropUploadDownload"),
    prop("fileName", "string", "dsPropUploadFileName"),
    prop("allowedTypes", "string[]", "dsPropUploadTypes"),
    { ...prop("maxSizeMb", "number", "dsPropUploadSize"), values: ["5", "3", "1"] },
    booleanProp("aria-invalid", "dsPropInvalid"),
    booleanProp("disabled", "dsPropUploadDisabled"),
    prop("onBlur", "() => void", "dsPropUploadBlur"),
    prop("id", "string", "dsPropFieldId"),
    prop("aria-label", "string", "dsPropPickerAriaLabel"),
    prop("aria-labelledby / aria-describedby", "string", "dsPropFieldAria"),
    requiredProp("ProjectImagesField value", "string[]", "dsPropImagesValue"),
    requiredProp("ProjectImagesField files", "ProjectImageFile[]", "dsPropImagesFiles"),
    requiredProp(
      "ProjectImagesField onChange",
      "(keys: string[]) => void",
      "dsPropSelectOnvaluechange",
    ),
    prop("ProjectImagesField uploadPath", "string", "dsPropImagesUpload"),
    prop("ProjectImagesField maxSizeMb", "number", "dsPropImagesSize", "5"),
    { ...booleanProp("ProjectImagesField disabled", "dsPropUploadDisabled"), fixed: true },
    requiredProp("FileLink value", "string", "dsPropFileLinkValue"),
    prop("FileLink children", "ReactNode", "dsPropFileLinkChildren"),
  ],
  guidelines: [
    {
      rule: "dsRuleUploadLimits",
      why: "dsRuleUploadLimitsWhy",
      do: { text: "dsRuleUploadLimitsDo", demo: <UploadDemo /> },
      dont: { text: "dsRuleUploadLimitsDont", demo: <UploadDemo unlimited /> },
    },
  ],
  related: ["template-field-control", "field-error", "label"],
};
