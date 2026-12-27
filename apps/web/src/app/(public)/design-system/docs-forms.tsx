"use client";

import { isSimpleEmail } from "@hackos/shared/forms";
import { useEffect, useId, useState } from "react";
import { CharacterCount, overLimit } from "@/components/common/character-count";
import { Row, RowGroup } from "@/components/common/form-rows";
import { SaveStatus } from "@/components/common/save-status";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { Field, FieldStates } from "./doc-field";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  type PropRow,
  prop,
  requiredProp,
} from "./doc-kit";
import { INPUT_SIZES } from "./doc-props";

function InputDemo() {
  const { t } = useLocale();
  const [email, setEmail] = useState("ada@");
  const valid = isSimpleEmail(email);
  return (
    <div className="w-full space-y-4">
      <Field label={t("name")}>{(field) => <Input {...field} defaultValue="Ada Lovelace" />}</Field>
      <Field label={t("email")} error={valid ? undefined : t("invalidEmail")}>
        {(field) => (
          <Input
            {...field}
            type="email"
            placeholder={t("emailPlaceholder")}
            value={email}
            aria-invalid={!valid}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
      </Field>
    </div>
  );
}

function InputPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Field label={t("email")}>
      {({ id }) => (
        <Input
          id={id}
          type="email"
          size={values.size as (typeof INPUT_SIZES)[number]}
          placeholder={String(values.placeholder)}
          aria-invalid={values["aria-invalid"] === true}
          readOnly={values.readOnly === true}
          disabled={values.disabled === true}
        />
      )}
    </Field>
  );
}

function InputSizes() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      {INPUT_SIZES.map((size) => (
        <MatrixRow key={size} label={size}>
          <Field label={t("name")}>
            {(field) => <Input {...field} size={size} defaultValue="Ada Lovelace" />}
          </Field>
        </MatrixRow>
      ))}
    </Preview>
  );
}

function FieldGuideline({ labelled }: { labelled: boolean }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="w-full space-y-2">
      {labelled && <Label htmlFor={id}>{t("email")}</Label>}
      <Input
        id={id}
        type="email"
        placeholder={labelled ? t("emailPlaceholder") : t("email")}
        aria-label={labelled ? undefined : t("email")}
      />
    </div>
  );
}

function TitleGuideline({ bare = false }: { bare?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-4">
      <Input
        size="lg"
        aria-label={t("titleLabel")}
        aria-required
        placeholder={`${t("titleLabel")} *`}
      />
      {bare ? (
        <Input aria-label={t("locationLabel")} placeholder={t("locationLabel")} />
      ) : (
        <Field label={t("locationLabel")}>{(field) => <Input {...field} />}</Field>
      )}
    </div>
  );
}

const TEXT_STATES = ["default", "aria-invalid", "readOnly", "disabled"] as const;

const TEXT_STATE_PROPS: readonly PropRow[] = [
  booleanProp("aria-invalid", "dsPropInvalid"),
  { ...booleanProp("aria-required", "dsPropAriaRequired"), fixed: true },
  booleanProp("readOnly", "dsPropReadOnly"),
  booleanProp("disabled", "dsPropDisabled"),
];

const VALUE_PROPS: readonly PropRow[] = [
  prop("value / defaultValue", "string", "dsPropTextValue"),
  prop("onChange", "(event: ChangeEvent) => void", "dsPropTextOnChange"),
];

export const INPUT_DOC: ComponentDoc = {
  purpose: "dsDocInputPurpose",
  usage: "dsDocInputUsage",
  variantNotes: [
    { label: "default", text: "dsVariantInputDefault" },
    { label: "lg", text: "dsVariantInputLg" },
  ],
  related: [
    "textarea",
    "select",
    "multilingual-input",
    "password-input",
    "label",
    "field-error",
    "datetime-input",
    "phone-input",
    "search-field",
    "form-rows",
    "form",
  ],
  accessibility: "dsDocInputA11y",
  playground: (values) => <InputPlayground values={values} />,
  preview: (
    <Preview>
      <InputDemo />
    </Preview>
  ),
  variants: <InputSizes />,
  states: (
    <FieldStates label="email" error="invalidEmail" states={TEXT_STATES}>
      {(field, state) => (
        <Input
          {...field}
          type="email"
          defaultValue={state === "aria-invalid" ? "ada@" : "ada@example.com"}
        />
      )}
    </FieldStates>
  ),
  props: [
    {
      name: "size",
      type: '"default" | "lg"',
      values: INPUT_SIZES,
      default: '"default"',
      description: "dsPropInputSize",
    },
    ...VALUE_PROPS,
    {
      name: "placeholder",
      type: "string",
      sample: "emailPlaceholder",
      description: "dsPropPlaceholder",
    },
    ...TEXT_STATE_PROPS,
    prop("…input attributes", "ComponentProps<input>", "dsPropInputRest"),
  ],
  guidelines: [
    {
      do: { text: "dsDocInputDo1", demo: <FieldGuideline labelled /> },
      dont: { text: "dsDocInputDont1", demo: <FieldGuideline labelled={false} /> },
    },
    {
      rule: "dsRuleInputTitle",
      why: "dsRuleInputTitleWhy",
      do: { text: "dsRuleInputTitleDo", demo: <TitleGuideline /> },
      dont: { text: "dsRuleInputTitleDont", demo: <TitleGuideline bare /> },
    },
    {
      rule: "dsRuleAppFields",
      why: "dsRuleAppFieldsWhy",
      do: { text: "dsRuleAppFieldsDo" },
      dont: { text: "dsRuleAppFieldsDont" },
    },
  ],
};

function TextareaDemo() {
  const { t } = useLocale();
  return (
    <Field label={t("notesLabel")}>
      {(field) => <Textarea {...field} defaultValue={t("designSystemSampleNote")} />}
    </Field>
  );
}

function TextareaGuideline({ long }: { long: boolean }) {
  const { t } = useLocale();
  return (
    <Field label={t(long ? "notesLabel" : "name")}>
      {(field) => (
        <Textarea {...field} defaultValue={long ? t("designSystemSampleNote") : "Ada Lovelace"} />
      )}
    </Field>
  );
}

function TextareaStates() {
  const { t } = useLocale();
  return (
    <FieldStates label="notesLabel" states={TEXT_STATES}>
      {(field, state) => (
        <Textarea
          {...field}
          defaultValue={state === "aria-invalid" ? "" : t("designSystemSampleNote")}
        />
      )}
    </FieldStates>
  );
}

function ReaderGuideline({ inside = false }: { inside?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  const reader = t("shownToApplicants");
  return (
    <div className="w-full space-y-2">
      <Label htmlFor={id}>{t("designSystemSampleDescription")}</Label>
      {!inside && (
        <p id={`${id}-reader`} className="type-meta">
          {reader}
        </p>
      )}
      <Textarea
        id={id}
        placeholder={inside ? reader : undefined}
        aria-describedby={inside ? undefined : `${id}-reader`}
      />
    </div>
  );
}

const SAMPLE_LIMIT = 60;

function LimitedText(props: { cut?: boolean }) {
  const { language } = useLocale();
  return <LimitedTextField key={language} {...props} />;
}

function LimitedTextField({ cut = false }: { cut?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  const [value, setValue] = useState(() => {
    const note = t("designSystemSampleNote").padEnd(SAMPLE_LIMIT + 8, ".");
    return cut ? note.slice(0, SAMPLE_LIMIT) : note;
  });
  return (
    <div className="w-full space-y-2">
      <Label htmlFor={id}>{t("notesLabel")}</Label>
      <Textarea
        id={id}
        value={value}
        onChange={(event) =>
          setValue(cut ? event.target.value.slice(0, SAMPLE_LIMIT) : event.target.value)
        }
        aria-invalid={overLimit(value, SAMPLE_LIMIT)}
        aria-describedby={cut ? undefined : `${id}-count`}
      />
      {!cut && <CharacterCount id={`${id}-count`} value={value} max={SAMPLE_LIMIT} />}
    </div>
  );
}

export const TEXTAREA_DOC: ComponentDoc = {
  purpose: "dsDocTextareaPurpose",
  usage: "dsDocTextareaUsage",
  related: ["input", "markdown-field", "multilingual-input", "label", "field-error"],
  accessibility: "dsDocInputA11y",
  preview: (
    <Preview>
      <TextareaDemo />
    </Preview>
  ),
  states: <TextareaStates />,
  props: [
    ...VALUE_PROPS,
    prop("rows", "number", "dsPropTextareaRows"),
    prop("placeholder", "string", "dsPropPlaceholder"),
    ...TEXT_STATE_PROPS,
    requiredProp("CharacterCount id", "string", "dsPropCharacterCountId"),
    requiredProp("CharacterCount value", "string", "dsPropCharacterCountValue"),
    requiredProp("CharacterCount max", "number", "dsPropCharacterCountMax"),
    prop("…textarea attributes", "ComponentProps<textarea>", "dsPropInputRest"),
  ],
  guidelines: [
    {
      do: { text: "dsDocTextareaDo1", demo: <TextareaGuideline long /> },
      dont: { text: "dsDocTextareaDont1", demo: <TextareaGuideline long={false} /> },
    },
    {
      rule: "dsRuleTextareaReader",
      why: "dsRuleTextareaReaderWhy",
      do: { text: "dsRuleTextareaReaderDo", demo: <ReaderGuideline /> },
      dont: { text: "dsRuleTextareaReaderDont", demo: <ReaderGuideline inside /> },
    },
    {
      rule: "dsRuleTextareaCount",
      why: "dsRuleTextareaCountWhy",
      do: { text: "dsRuleTextareaCountDo", demo: <LimitedText /> },
      dont: { text: "dsRuleTextareaCountDont", demo: <LimitedText cut /> },
    },
  ],
};

const ROLES = [
  ["participant", "participant"],
  ["mentor", "helpDeskRoleMentor"],
  ["judge", "judgeFallback"],
  ["sponsor", "roleSponsor"],
  ["organizer", "designSystemSampleOrganizer"],
  ["volunteer", "designSystemSampleVolunteer"],
] as const satisfies readonly (readonly [string, MessageKey])[];

function RoleItems() {
  const { t } = useLocale();
  return ROLES.map(([value, label]) => (
    <SelectItem key={value} value={value}>
      {t(label)}
    </SelectItem>
  ));
}

function SelectDemo() {
  const { t } = useLocale();
  const [role, setRole] = useState("mentor");
  const [second, setSecond] = useState("");
  return (
    <div className="w-full space-y-4">
      <Field label={t("colRole")}>
        {({ id }) => (
          <Select value={role} onValueChange={setRole}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <RoleItems />
            </SelectContent>
          </Select>
        )}
      </Field>
      <Field label={t("designSystemSampleSecondRole")}>
        {({ id }) => (
          <Select value={second} onValueChange={setSecond}>
            <SelectTrigger id={id} className="w-full">
              <SelectValue placeholder={t("selectPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <RoleItems />
            </SelectContent>
          </Select>
        )}
      </Field>
    </div>
  );
}

function SelectPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Field label={t("colRole")}>
      {({ id }) => (
        <Select disabled={values.disabled === true}>
          <SelectTrigger
            id={id}
            size={values["SelectTrigger size"] as "default" | "lg" | "content"}
            aria-invalid={values["SelectTrigger aria-invalid"] === true}
            className="w-full"
          >
            <SelectValue placeholder={String(values["SelectValue placeholder"])} />
          </SelectTrigger>
          <SelectContent>
            <RoleItems />
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

function SelectVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      {(["default", "lg", "content"] as const).map((size) => (
        <MatrixRow key={size} label={size}>
          <Field label={t("designSystemSampleChoice")} className="max-w-56">
            {({ id }) => (
              <Select defaultValue="later">
                <SelectTrigger id={id} size={size} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="now">{t("designSystemSampleChoiceNowBody")}</SelectItem>
                  <SelectItem value="later">{t("designSystemSampleChoiceLaterBody")}</SelectItem>
                </SelectContent>
              </Select>
            )}
          </Field>
        </MatrixRow>
      ))}
      <MatrixRow label="bare">
        <SelectInRow bare />
      </MatrixRow>
      <MatrixRow label="SelectGroup, SelectLabel">
        <Field label={t("colRole")} className="max-w-56">
          {({ id }) => (
            <Select defaultValue="mentor">
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>{t("designSystemSampleTeam")}</SelectLabel>
                  <SelectItem value="organizer">{t("designSystemSampleOrganizer")}</SelectItem>
                  <SelectItem value="volunteer">{t("designSystemSampleVolunteer")}</SelectItem>
                </SelectGroup>
                <SelectGroup>
                  <SelectLabel>{t("designSystemSampleGuests")}</SelectLabel>
                  <SelectItem value="mentor">{t("helpDeskRoleMentor")}</SelectItem>
                  <SelectItem value="judge">{t("judgeFallback")}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          )}
        </Field>
      </MatrixRow>
    </Preview>
  );
}

function SelectGuideline({ long }: { long: boolean }) {
  const { t } = useLocale();
  return (
    <Field label={t(long ? "colRole" : "designSystemSampleChoice")}>
      {({ id }) => (
        <Select defaultValue={long ? "mentor" : "now"}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {long ? (
              <RoleItems />
            ) : (
              <>
                <SelectItem value="now">{t("designSystemSampleChoiceNowBody")}</SelectItem>
                <SelectItem value="later">{t("designSystemSampleChoiceLaterBody")}</SelectItem>
              </>
            )}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

function SelectInRow({ bare = false }: { bare?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="w-full">
      <RowGroup>
        <Row className="justify-between">
          <Label htmlFor={id} className="font-normal">
            {t("colRole")}
          </Label>
          <Select bare={bare} defaultValue="mentor">
            <SelectTrigger id={id}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <RoleItems />
            </SelectContent>
          </Select>
        </Row>
      </RowGroup>
    </div>
  );
}

function SelectStates() {
  const { t } = useLocale();
  return (
    <FieldStates label="colRole" error="designSystemSamplePickError">
      {({ disabled, ...field }, state) => (
        <Select defaultValue={state === "aria-invalid" ? undefined : "mentor"} disabled={disabled}>
          <SelectTrigger {...field} className="w-full">
            <SelectValue placeholder={t("selectPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <RoleItems />
          </SelectContent>
        </Select>
      )}
    </FieldStates>
  );
}

export const SELECT_DOC: ComponentDoc = {
  purpose: "dsDocSelectPurpose",
  usage: "dsDocSelectUsage",
  related: [
    "segmented-control",
    "multi-select",
    "checkbox",
    "radio-group",
    "entity-combobox",
    "input",
  ],
  accessibility: "dsDocSelectA11y",
  playground: (values) => <SelectPlayground values={values} />,
  preview: (
    <Preview>
      <SelectDemo />
    </Preview>
  ),
  variants: <SelectVariants />,
  states: <SelectStates />,
  props: [
    prop("value / defaultValue", "string", "dsPropSelectValueDefaultvalue"),
    prop("onValueChange", "(value: string) => void", "dsPropSelectOnvaluechange"),
    booleanProp("disabled", "dsPropDisabled"),
    {
      name: "SelectTrigger size",
      type: '"default" | "lg" | "content"',
      values: ["default", "lg", "content"],
      default: '"default"',
      description: "dsPropSelectSelecttriggerSize",
    },
    booleanProp("SelectTrigger aria-invalid", "dsPropInvalid"),
    { ...booleanProp("SelectTrigger aria-required", "dsPropAriaRequired"), fixed: true },
    {
      name: "SelectValue placeholder",
      type: "string",
      sample: "selectPlaceholder",
      description: "dsPropSelectPlaceholder",
    },
    requiredProp("SelectItem value", "string", "dsPropSelectItemValue"),
    { ...booleanProp("SelectItem disabled", "dsPropSelectItemDisabled"), fixed: true },
    { ...booleanProp("bare", "dsPropSelectBare"), fixed: true },
    { ...booleanProp("SelectContent attached", "dsPropSelectAttached"), fixed: true },
    prop("SelectGroup / SelectLabel", "component", "dsPropSelectGroup"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSelectDo1", demo: <SelectGuideline long /> },
      dont: { text: "dsDocSelectDont1", demo: <SelectGuideline long={false} /> },
    },
    {
      do: { text: "dsDocSelectDo2", demo: <SelectInRow bare /> },
      dont: { text: "dsDocSelectDont2", demo: <SelectInRow /> },
    },
  ],
};

function CheckboxLine({
  label,
  ...props
}: React.ComponentProps<typeof Checkbox> & { label: string }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} {...props} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

const RECIPIENTS = ROLES.slice(0, 3);

function CheckboxDemo() {
  const { t } = useLocale();
  const [chosen, setChosen] = useState<readonly string[]>(["mentor"]);
  const all = chosen.length === RECIPIENTS.length;
  return (
    <fieldset className="space-y-3">
      <legend className="type-row-title">{t("designSystemSampleRecipients")}</legend>
      <CheckboxLine
        label={t("selectAll")}
        checked={all || (chosen.length > 0 && "indeterminate")}
        onCheckedChange={() => setChosen(all ? [] : RECIPIENTS.map(([value]) => value))}
      />
      <div className="space-y-3 pl-6">
        {RECIPIENTS.map(([value, label]) => (
          <CheckboxLine
            key={value}
            label={t(label)}
            checked={chosen.includes(value)}
            onCheckedChange={(checked) =>
              setChosen((current) =>
                checked ? [...current, value] : current.filter((item) => item !== value),
              )
            }
          />
        ))}
      </div>
    </fieldset>
  );
}

function CheckboxPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  const start = String(values.defaultChecked);
  return (
    <CheckboxLine
      key={start}
      label={t("designSystemSampleCheckbox")}
      defaultChecked={start === "indeterminate" ? start : start === "true"}
      aria-invalid={values["aria-invalid"] === true}
      disabled={values.disabled === true}
    />
  );
}

function CheckboxStates() {
  const { t } = useLocale();
  const states = {
    unchecked: {},
    checked: { defaultChecked: true },
    indeterminate: { defaultChecked: "indeterminate" },
    "aria-invalid": { "aria-invalid": true },
    disabled: { disabled: true },
    "disabled, checked": { disabled: true, defaultChecked: true },
  } as const;
  return (
    <Preview className="block space-y-4">
      {Object.entries(states).map(([state, props]) => (
        <MatrixRow key={state} label={state}>
          <CheckboxLine label={t("designSystemSampleCheckbox")} {...props} />
        </MatrixRow>
      ))}
    </Preview>
  );
}

function CheckboxGuideline({ label }: { label: MessageKey }) {
  const { t } = useLocale();
  return <CheckboxLine label={t(label)} defaultChecked />;
}

function AnswerGuideline({ ticked }: { ticked: boolean }) {
  const { t } = useLocale();
  if (ticked) return <CheckboxLine label={t("designSystemSampleMeal")} checked disabled />;
  return (
    <dl className="flex flex-wrap gap-x-4 text-sm">
      <dt>{t("designSystemSampleMeal")}</dt>
      <dd className="text-muted-foreground">{t("rsvpWillAttend")}</dd>
    </dl>
  );
}

export const CHECKBOX_DOC: ComponentDoc = {
  purpose: "dsDocCheckboxPurpose",
  usage: "dsDocCheckboxUsage",
  related: ["switch", "select", "multi-select", "radio-group", "label", "form-rows"],
  accessibility: "dsDocCheckboxA11y",
  playground: (values) => <CheckboxPlayground values={values} />,
  preview: (
    <Preview>
      <CheckboxDemo />
    </Preview>
  ),
  states: <CheckboxStates />,
  props: [
    prop("checked", 'boolean | "indeterminate"', "dsPropCheckboxCheckedDefaultchecked"),
    {
      name: "defaultChecked",
      type: 'boolean | "indeterminate"',
      values: ["false", "true", "indeterminate"],
      default: "false",
      description: "dsPropCheckboxDefaultChecked",
    },
    prop(
      "onCheckedChange",
      '(checked: boolean | "indeterminate") => void',
      "dsPropCheckboxOncheckedchange",
    ),
    booleanProp("aria-invalid", "dsPropInvalid"),
    booleanProp("disabled", "dsPropDisabled"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocCheckboxDo1",
        demo: <CheckboxGuideline label="designSystemSampleCheckbox" />,
      },
      dont: {
        text: "dsDocCheckboxDont1",
        demo: <CheckboxGuideline label="designSystemSampleCheckboxNegative" />,
      },
    },
    {
      do: { text: "dsDocCheckboxDo2", demo: <AnswerGuideline ticked={false} /> },
      dont: { text: "dsDocCheckboxDont2", demo: <AnswerGuideline ticked /> },
    },
    {
      rule: "dsRuleAppChoices",
      why: "dsRuleAppChoicesWhy",
      do: { text: "dsRuleAppChoicesDo" },
      dont: { text: "dsRuleAppChoicesDont" },
    },
  ],
};

function SwitchLine({ label, ...props }: React.ComponentProps<typeof Switch> & { label: string }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <Switch id={id} {...props} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

function SwitchDemo() {
  const { t } = useLocale();
  const [on, setOn] = useState(true);
  const [state, setState] = useState<SaveState>("saved");
  useEffect(() => {
    if (state !== "saving") return;
    const timer = setTimeout(() => setState("saved"), 600);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <div className="flex min-h-control flex-wrap items-center gap-4">
      <SwitchLine
        label={t("designSystemSampleSwitch")}
        checked={on}
        onCheckedChange={(checked) => {
          setOn(checked);
          setState("saving");
        }}
      />
      <SaveStatus state={state} />
    </div>
  );
}

function SwitchStates() {
  const { t } = useLocale();
  const states = {
    off: {},
    on: { defaultChecked: true },
    disabled: { disabled: true },
    "disabled, on": { disabled: true, defaultChecked: true },
  } as const;
  return (
    <Preview className="block space-y-4">
      {Object.entries(states).map(([state, props]) => (
        <MatrixRow key={state} label={state}>
          <SwitchLine label={t("designSystemSampleSwitch")} {...props} />
        </MatrixRow>
      ))}
    </Preview>
  );
}

function SwitchBesideSave() {
  const { t } = useLocale();
  return (
    <div className="space-y-3">
      <SwitchLine label={t("designSystemSampleSwitch")} defaultChecked />
      <Button>{t("createRole")}</Button>
    </div>
  );
}

export const SWITCH_DOC: ComponentDoc = {
  purpose: "dsDocSwitchPurpose",
  usage: "dsDocSwitchUsage",
  related: [
    "checkbox",
    "save-status",
    "form-rows",
    "contextual-save-bar",
    "permission-state-control",
  ],
  accessibility: "dsDocSwitchA11y",
  preview: (
    <Preview>
      <SwitchDemo />
    </Preview>
  ),
  states: <SwitchStates />,
  props: [
    prop("checked / defaultChecked", "boolean", "dsPropSwitchCheckedDefaultchecked", "false"),
    prop("onCheckedChange", "(checked: boolean) => void", "dsPropSwitchOncheckedchange"),
    booleanProp("disabled", "dsPropDisabled"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSwitchDo1", demo: <SwitchDemo /> },
      dont: { text: "dsDocSwitchDont1", demo: <SwitchBesideSave /> },
    },
  ],
};
