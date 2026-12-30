"use client";

import { isSimpleEmail } from "@hackos/shared/forms";
import { intlLocales } from "@hackos/shared/intl";
import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { CalendarIcon } from "@phosphor-icons/react/dist/csr/Calendar";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EmptyLine } from "@/components/common/empty-state";
import { FieldAction } from "@/components/common/field-action";
import {
  CheckboxRow,
  ChoiceRow,
  FieldRow,
  FormRowsVariant,
  RowGroup,
  SummaryRow,
  SwitchRow,
} from "@/components/common/form-rows";
import { GuestSpeakersField } from "@/components/common/guest-speakers-field";
import { LanguageMenuItems, LanguageSelect } from "@/components/common/language-select";
import { MarkdownField } from "@/components/common/markdown-field";
import { Modal } from "@/components/common/modal";
import { MultiSelect } from "@/components/common/multi-select";
import { PasswordInput } from "@/components/common/password-input";
import { SearchField } from "@/components/common/search-field";
import { SubmitButton } from "@/components/common/submit-button";
import { TimezonePicker } from "@/components/common/timezone-picker";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { FieldError } from "@/components/ui/field-error";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { RadioGroup, RadioOption, RadioSwatch } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { useAppForm } from "@/hooks/use-app-form";
import { LANGS, languageName, type MessageKey, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { AccountMenuDemo } from "./account-menu-demo";
import { InForm, PublicBar, SampleEmailField, SampleEventField } from "./contexts";
import { Field, FieldPlayground, FieldStates, Held } from "./doc-field";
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
import { SAMPLE_PEOPLE } from "./samples";

const FIELD_ID_PROPS: readonly PropRow[] = [
  prop("id", "string", "dsPropFieldId"),
  prop("aria-labelledby / aria-describedby", "string", "dsPropFieldAria"),
  prop("className", "string", "dsPropClassName"),
];

const ARIA_REQUIRED: PropRow = {
  ...booleanProp("aria-required", "dsPropAriaRequired"),
  fixed: true,
};

function PasswordDemo() {
  const { t } = useLocale();
  return (
    <Field label={t("password")}>
      {(field) => (
        <Held initial="correct horse">
          {(value, setValue) => (
            <PasswordInput
              {...field}
              autoComplete="off"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </Held>
      )}
    </Field>
  );
}

function HiddenSecret() {
  const { t } = useLocale();
  return (
    <Field label={t("password")}>
      {(field) => (
        <Input {...field} type="password" autoComplete="off" defaultValue="correct horse" />
      )}
    </Field>
  );
}

function PasswordRule({ asPlaceholder = false }: { asPlaceholder?: boolean }) {
  const { t } = useLocale();
  const rule = t("atLeastEight");
  return (
    <div className="w-full space-y-2">
      <Field label={t("password")}>
        {(field) => (
          <PasswordInput
            {...field}
            autoComplete="off"
            placeholder={asPlaceholder ? rule : undefined}
          />
        )}
      </Field>
      {!asPlaceholder && <p className="type-meta">{rule}</p>}
    </div>
  );
}

export const PASSWORD_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocPasswordInputPurpose",
  usage: "dsDocPasswordInputUsage",
  accessibility: "dsDocPasswordInputA11y",
  playground: (values) => (
    <FieldPlayground label="password" values={values}>
      {(field) => <PasswordInput {...field} autoComplete="off" defaultValue="correct horse" />}
    </FieldPlayground>
  ),
  preview: (
    <InForm before={<SampleEmailField />} submit="signIn">
      <PasswordDemo />
    </InForm>
  ),
  states: (
    <FieldStates label="password">
      {(field, state) => (
        <PasswordInput
          {...field}
          autoComplete="off"
          defaultValue={state === "aria-invalid" ? "" : "correct horse"}
        />
      )}
    </FieldStates>
  ),
  props: [
    prop("autoComplete", '"current-password" | "new-password"', "dsPropPasswordAutocomplete"),
    booleanProp("aria-invalid", "dsPropInvalid"),
    booleanProp("disabled", "dsPropPasswordDisabled"),
    prop("…Input props", "ComponentProps<Input>", "dsPropPasswordInputRest"),
  ],
  guidelines: [
    {
      rule: "dsRulePasswordReveal",
      why: "dsRulePasswordRevealWhy",
      do: { text: "dsRulePasswordRevealDo", demo: <PasswordDemo /> },
      dont: { text: "dsRulePasswordRevealDont", demo: <HiddenSecret /> },
    },
    {
      rule: "dsRulePasswordRule",
      why: "dsRulePasswordRuleWhy",
      do: { text: "dsRulePasswordRuleDo", demo: <PasswordRule /> },
      dont: { text: "dsRulePasswordRuleDont", demo: <PasswordRule asPlaceholder /> },
    },
  ],
  related: ["auth-fields", "input", "field-action", "icon-button", "label"],
};

function FieldActionDemo({
  inset = true,
  disabled = false,
}: {
  inset?: boolean;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const clear = t("clearSearch");
  return (
    <Field label={t("designSystemSampleRoom")}>
      {(field) => (
        <Held initial="Aula 2.1">
          {(value, setValue) => (
            <div className="relative">
              <Input
                {...field}
                className="pr-10"
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
              {inset ? (
                <FieldAction
                  label={clear}
                  disabled={disabled || !value}
                  onClick={() => setValue("")}
                >
                  <XIcon aria-hidden="true" />
                </FieldAction>
              ) : (
                <IconButton
                  variant="outline"
                  label={clear}
                  className="absolute inset-y-0 right-0"
                  onClick={() => setValue("")}
                >
                  <XIcon aria-hidden="true" />
                </IconButton>
              )}
            </div>
          )}
        </Held>
      )}
    </Field>
  );
}

export const FIELD_ACTION_DOC: ComponentDoc = {
  purpose: "dsDocFieldActionPurpose",
  usage: "dsDocFieldActionUsage",
  accessibility: "dsDocFieldActionA11y",
  playground: ({ disabled }) => <FieldActionDemo disabled={disabled === true} />,
  preview: (
    <Preview>
      <FieldActionDemo />
    </Preview>
  ),
  variantNotes: [
    {
      label: "onClick",
      title: "clearSearch",
      text: "dsVariantFieldActionClear",
      demo: <FieldActionDemo />,
    },
    {
      label: "aria-pressed",
      title: "showPassword",
      text: "dsVariantFieldActionReveal",
      demo: <PasswordDemo />,
    },
  ],
  props: [
    requiredProp("label", "string", "dsPropFieldActionLabel"),
    prop("children", "ReactNode", "dsPropFieldActionIcon"),
    prop("onClick", "MouseEventHandler", "dsPropFieldActionClick"),
    booleanProp("disabled", "dsPropFieldActionDisabled"),
  ],
  guidelines: [
    {
      rule: "dsRuleFieldActionInset",
      do: { text: "dsDocFieldActionDo", demo: <FieldActionDemo /> },
      dont: { text: "dsDocFieldActionDont", demo: <FieldActionDemo inset={false} /> },
    },
  ],
  related: ["input", "icon-button", "password-input", "search-field"],
};

function PhoneDemo() {
  const { t } = useLocale();
  return (
    <Field label={t("designSystemSamplePhone")}>
      {(field) => (
        <Held initial="+34 600 11 12 22">
          {(value, setValue) => <PhoneInput {...field} value={value} onChange={setValue} />}
        </Held>
      )}
    </Field>
  );
}

function PlainPhone({ split = false }: { split?: boolean }) {
  const { t } = useLocale();
  return (
    <Field label={t("designSystemSamplePhone")}>
      {(field) => (
        <div className="flex gap-2">
          {split && (
            <Input
              aria-label={t("dsSamplePhonePrefix")}
              className="w-16 shrink-0"
              defaultValue="+34"
            />
          )}
          <Input {...field} type="tel" defaultValue={split ? "600111222" : "+34600111222"} />
        </div>
      )}
    </Field>
  );
}

export const PHONE_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocPhoneInputPurpose",
  usage: "dsDocPhoneInputUsage",
  accessibility: "dsDocPhoneInputA11y",
  playground: (values) => (
    <FieldPlayground
      label="designSystemSamplePhone"
      error="designSystemSamplePhoneError"
      values={values}
    >
      {(field) => (
        <Held initial="+34 600 11 12 22">
          {(value, setValue) => <PhoneInput {...field} value={value} onChange={setValue} />}
        </Held>
      )}
    </FieldPlayground>
  ),
  preview: (
    <InForm before={<SampleEmailField />} submit="saveChanges">
      <PhoneDemo />
    </InForm>
  ),
  states: (
    <FieldStates label="designSystemSamplePhone" error="designSystemSamplePhoneError">
      {(field, state) => (
        <Held initial={state === "aria-invalid" ? "600 11" : "+34 600 11 12 22"}>
          {(value, setValue) => <PhoneInput {...field} value={value} onChange={setValue} />}
        </Held>
      )}
    </FieldStates>
  ),
  props: [
    requiredProp("value", "string", "dsPropPhoneInputValue"),
    requiredProp("onChange", "(value: string) => void", "dsPropPhoneInputChange"),
    booleanProp("aria-invalid", "dsPropInvalid"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("…Input props", "ComponentProps<Input>", "dsPropPhoneInputRest"),
  ],
  guidelines: [
    {
      rule: "dsRulePhoneGroups",
      why: "dsRulePhoneGroupsWhy",
      do: { text: "dsRulePhoneGroupsDo", demo: <PhoneDemo /> },
      dont: { text: "dsRulePhoneGroupsDont", demo: <PlainPhone /> },
    },
    {
      rule: "dsRulePhonePrefix",
      why: "dsRulePhonePrefixWhy",
      do: { text: "dsRulePhonePrefixDo", demo: <PhoneDemo /> },
      dont: { text: "dsRulePhonePrefixDont", demo: <PlainPhone split /> },
    },
  ],
  related: ["input", "label"],
};

function SearchDemo({ initial = "" }: { initial?: string }) {
  const { t } = useLocale();
  const [query, setQuery] = useState(initial);
  const found = SAMPLE_PEOPLE.slice(0, 5).filter((person) =>
    normalizeSearchText(person.name).includes(normalizeSearchText(query)),
  );
  return (
    <div className="w-full max-w-sm space-y-3">
      <SearchField label={t("designSystemSampleSearch")} value={query} onValueChange={setQuery} />
      {found.length > 0 ? (
        <ul className="divide-y text-sm">
          {found.map((person) => (
            <li key={person.id} className="py-1.5">
              {person.name}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyLine>{t("designSystemNoMatches")}</EmptyLine>
      )}
    </div>
  );
}

function SearchSample({ label, initial = "" }: { label: string; initial?: string }) {
  return (
    <Held initial={initial}>
      {(value, setValue) => (
        <SearchField
          label={label}
          value={value}
          onValueChange={setValue}
          className="w-full max-w-sm"
        />
      )}
    </Held>
  );
}

function SearchGuideline({ label, initial }: { label: MessageKey; initial?: string }) {
  const { t } = useLocale();
  return <SearchSample label={t(label)} initial={initial} />;
}

export const SEARCH_FIELD_DOC: ComponentDoc = {
  purpose: "dsDocSearchFieldPurpose",
  usage: "dsDocSearchFieldUsage",
  accessibility: "dsDocSearchFieldA11y",
  playground: ({ label }) => <SearchSample label={String(label)} />,
  preview: (
    <Preview className="min-h-64 items-start">
      <SearchDemo />
    </Preview>
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label={'value=""'}>
        <SearchGuideline label="designSystemSampleSearch" />
      </MatrixRow>
      <MatrixRow label="value">
        <SearchGuideline label="designSystemSampleSearch" initial="Ada" />
      </MatrixRow>
      <MatrixRow label="0 / 5">
        <SearchDemo initial="Turing" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    {
      ...requiredProp("label", "string", "dsPropSearchFieldLabel"),
      sample: "designSystemSampleSearch",
    },
    requiredProp("value", "string", "dsPropSearchFieldValue"),
    requiredProp("onValueChange", "(value: string) => void", "dsPropSearchFieldChange"),
    prop("placeholder", "string", "dsPropSearchFieldPlaceholder", "label"),
    { ...booleanProp("autoFocus", "dsPropSearchFieldAutofocus"), fixed: true },
    prop("inputRef", "RefObject<HTMLInputElement | null>", "dsPropSearchFieldRef"),
    prop("id", "string", "dsPropSearchFieldId"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleSearchName",
      why: "dsRuleSearchNameWhy",
      do: {
        text: "dsDocSearchFieldDo1",
        demo: <SearchGuideline label="designSystemSampleSearch" />,
      },
      dont: { text: "dsDocSearchFieldDont1", demo: <SearchGuideline label="designSystemSearch" /> },
    },
  ],
  related: ["input", "shortcut-hint", "filter-menu", "list-toolbar", "command", "entity-combobox"],
};

function DateTimeDemo() {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-4">
      <Field label={t("colOpens")}>
        {(field) => (
          <Held initial="2027-02-12T10:00">
            {(value, setValue) => <DateTimeInput {...field} value={value} onChange={setValue} />}
          </Held>
        )}
      </Field>
      <Field label={t("colCloses")}>
        {(field) => (
          <Held initial="">
            {(value, setValue) => (
              <DateTimeInput
                {...field}
                value={value}
                onChange={setValue}
                nullOption={{
                  label: t("neverCloses"),
                  defaultValue: () => "2027-02-14T18:00",
                }}
              />
            )}
          </Held>
        )}
      </Field>
    </div>
  );
}

/** `drawn` stands for the browser's own field, which the app never shows. */
function WrittenDate({ drawn }: { drawn?: string }) {
  const { t } = useLocale();
  return (
    <Field label={t("colCloses")}>
      {(field) =>
        drawn ? (
          <Input {...field} readOnly value={drawn} />
        ) : (
          <Held initial="2026-12-23">
            {(value, setValue) => (
              <DateTimeInput {...field} type="date" value={value} onChange={setValue} />
            )}
          </Held>
        )
      }
    </Field>
  );
}

function ClosingDate({ named }: { named: boolean }) {
  const { t } = useLocale();
  return (
    <Field label={t("colCloses")}>
      {(field) => (
        <Held initial="">
          {(value, setValue) => (
            <DateTimeInput
              {...field}
              value={value}
              onChange={setValue}
              nullOption={
                named
                  ? { label: t("neverCloses"), defaultValue: () => "2027-02-14T18:00" }
                  : undefined
              }
            />
          )}
        </Held>
      )}
    </Field>
  );
}

function DateTimePlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  const type = values.type as "date" | "datetime-local";
  return (
    <Field label={t("colStarts")}>
      {({ id }) => (
        <Held key={type} initial={type === "date" ? "2027-02-12" : "2027-02-12T10:00"}>
          {(value, setValue) => (
            <DateTimeInput
              id={id}
              type={type}
              clearable={values.clearable === true}
              aria-invalid={values["aria-invalid"] === true}
              disabled={values.disabled === true}
              value={value}
              onChange={setValue}
            />
          )}
        </Held>
      )}
    </Field>
  );
}

function DateTimeVariants() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-6">
      <MatrixRow label={'type="date"'}>
        <Field label={t("fieldKindDate")}>
          {(field) => (
            <Held initial="2027-02-12">
              {(value, setValue) => (
                <DateTimeInput {...field} type="date" value={value} onChange={setValue} />
              )}
            </Held>
          )}
        </Field>
      </MatrixRow>
      <MatrixRow label="min, max">
        <Field label={t("colStarts")}>
          {(field) => (
            <Held initial="2027-02-12T10:00">
              {(value, setValue) => (
                <DateTimeInput
                  {...field}
                  min="2027-02-12T09:00"
                  max="2027-02-14T18:00"
                  value={value}
                  onChange={setValue}
                />
              )}
            </Held>
          )}
        </Field>
      </MatrixRow>
      <MatrixRow label="suggestedDate">
        <Field label={t("colStarts")}>
          {(field) => (
            <Held initial="">
              {(value, setValue) => (
                <DateTimeInput
                  {...field}
                  suggestedDate="2027-02-12"
                  value={value}
                  onChange={setValue}
                />
              )}
            </Held>
          )}
        </Field>
      </MatrixRow>
      <MatrixRow label="clearable={false}">
        <Field label={t("colStarts")}>
          {(field) => (
            <Held initial="2027-02-12T10:00">
              {(value, setValue) => (
                <DateTimeInput {...field} clearable={false} value={value} onChange={setValue} />
              )}
            </Held>
          )}
        </Field>
      </MatrixRow>
    </Preview>
  );
}

export const DATETIME_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocDateTimeInputPurpose",
  usage: "dsDocDateTimeInputUsage",
  accessibility: "dsDocDateTimeInputA11y",
  playground: (values) => <DateTimePlayground values={values} />,
  preview: (
    <Preview>
      <DateTimeDemo />
    </Preview>
  ),
  variants: <DateTimeVariants />,
  states: (
    <FieldStates label="colStarts" error="designSystemSampleDateError">
      {(field, state) => (
        <Held initial={state === "aria-invalid" ? "" : "2027-02-12T10:00"}>
          {(value, setValue) => <DateTimeInput {...field} value={value} onChange={setValue} />}
        </Held>
      )}
    </FieldStates>
  ),
  props: [
    requiredProp("value", "string", "dsPropDateTimeInputValue"),
    requiredProp("onChange", "(value: string) => void", "dsPropSelectOnvaluechange"),
    {
      name: "type",
      type: '"date" | "datetime-local"',
      values: ["datetime-local", "date"],
      default: '"datetime-local"',
      description: "dsPropDateTimeInputType",
    },
    prop("nullOption", "{ label: string; defaultValue?: () => string }", "dsPropDateTimeInputNull"),
    prop("suggestedDate", "string", "dsPropDateTimeInputSuggested", '""'),
    prop("initialDay", "string", "dsPropDateTimeInputInitialDay"),
    prop("min / max", "string", "dsPropDateTimeInputRange"),
    prop("step", "number", "dsPropDateTimeInputStep"),
    prop("clearable", "boolean", "dsPropDateTimeInputClear", "true"),
    prop("onClear", "() => void", "dsPropDateTimeInputOnClear"),
    prop("explains", "false", "dsPropDateTimeInputExplains"),
    booleanProp("aria-invalid", "dsPropInvalid"),
    booleanProp("disabled", "dsPropDateTimeInputDisabled"),
    ARIA_REQUIRED,
    ...FIELD_ID_PROPS,
  ],
  guidelines: [
    {
      rule: "dsRuleDateReads",
      why: "dsRuleDateReadsWhy",
      do: { text: "dsRuleDateReadsDo", demo: <WrittenDate /> },
      dont: { text: "dsRuleDateReadsDont", demo: <WrittenDate drawn="12/23/2026" /> },
    },
    {
      rule: "dsRuleDateNone",
      why: "dsRuleDateNoneWhy",
      do: { text: "dsRuleDateNoneDo", demo: <ClosingDate named /> },
      dont: { text: "dsRuleDateNoneDont", demo: <ClosingDate named={false} /> },
    },
  ],
  related: ["input", "timezone-picker", "label"],
};

const OPTIONS = SAMPLE_PEOPLE.slice(0, 8).map((person) => ({
  value: person.id,
  label: person.name,
  description: person.role,
}));

function PeopleSelect({
  initial = ["1", "3"],
  ...props
}: { initial?: string[] } & Partial<React.ComponentProps<typeof MultiSelect>>) {
  const { t } = useLocale();
  return (
    <Field label={t("designSystemSamplePeople")} className="max-w-md">
      {({ id }) => (
        <Held initial={initial}>
          {(value, setValue) => (
            <MultiSelect
              id={id}
              options={OPTIONS}
              value={value}
              onChange={setValue}
              searchPlaceholder={t("designSystemSampleSearch")}
              {...props}
            />
          )}
        </Held>
      )}
    </Field>
  );
}

function CreatableSelect() {
  const { t } = useLocale();
  const [options, setOptions] = useState(["React", "Rust", "Kotlin"]);
  const [value, setValue] = useState(["React"]);
  const [query, setQuery] = useState("");
  return (
    <Field label={t("designSystemSampleTechnologies")} className="max-w-md">
      {({ id }) => (
        <MultiSelect
          id={id}
          options={options.map((name) => ({ value: name, label: name }))}
          value={value}
          onChange={setValue}
          searchQuery={query}
          onSearchChange={setQuery}
          onCreateOption={(name) => {
            setOptions([...options, name]);
            setValue([...value, name]);
            setQuery("");
          }}
        />
      )}
    </Field>
  );
}

export const MULTI_SELECT_DOC: ComponentDoc = {
  purpose: "dsDocMultiSelectPurpose",
  usage: "dsDocMultiSelectUsage",
  accessibility: "dsDocMultiSelectA11y",
  playground: (values) => (
    <PeopleSelect
      plain={values.plain === true}
      aria-invalid={values["aria-invalid"] === true}
      disabled={values.disabled === true}
    />
  ),
  preview: (
    <Preview className="block space-y-4">
      <PeopleSelect initial={[]} />
      <CreatableSelect />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="default">
        <PeopleSelect />
      </MatrixRow>
      <MatrixRow label="maxVisibleBadges={2}">
        <PeopleSelect initial={["1", "2", "3", "4", "5"]} maxVisibleBadges={2} />
      </MatrixRow>
      <MatrixRow label="plain">
        <PeopleSelect plain />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <FieldStates label="designSystemSamplePeople" error="designSystemSamplePickError">
      {(field, state) => (
        <Held initial={state === "aria-invalid" ? [] : ["1", "3"]}>
          {(value, setValue) => (
            <MultiSelect {...field} options={OPTIONS} value={value} onChange={setValue} />
          )}
        </Held>
      )}
    </FieldStates>
  ),
  props: [
    requiredProp(
      "options",
      "{ value: string; label: string; description?: string }[]",
      "dsPropMultiSelectOptions",
    ),
    requiredProp("value", "string[]", "dsPropMultiSelectValue"),
    requiredProp("onChange", "(value: string[]) => void", "dsPropMultiSelectChange"),
    booleanProp("plain", "dsPropMultiSelectPlain"),
    prop("maxVisibleBadges", "number", "dsPropMultiSelectBadges"),
    prop(
      "searchQuery / onSearchChange",
      "string / (value: string) => void",
      "dsPropMultiSelectSearch",
    ),
    prop("onCreateOption", "(name: string) => void", "dsPropMultiSelectCreate"),
    { ...booleanProp("creating", "dsPropMultiSelectCreating"), fixed: true },
    prop("placeholder", "string", "dsPropPickerPlaceholder"),
    prop("searchPlaceholder", "string", "dsPropPickerSearchPlaceholder"),
    prop("emptyText", "string", "dsPropPickerEmpty"),
    booleanProp("aria-invalid", "dsPropInvalid"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("onBlur", "() => void", "dsPropPickerBlur"),
    prop("onOpenChange", "(open: boolean) => void", "dsPropMultiSelectOpenChange"),
    prop("aria-label", "string", "dsPropPickerAriaLabel"),
    prop("name", "string", "dsPropMultiSelectName"),
    ARIA_REQUIRED,
    ...FIELD_ID_PROPS,
  ],
  guidelines: [
    {
      do: {
        text: "dsDocMultiSelectDo1",
        demo: <PeopleSelect initial={["1", "2", "3", "4", "5", "6"]} maxVisibleBadges={1} />,
      },
      dont: {
        text: "dsDocMultiSelectDont1",
        demo: <PeopleSelect initial={["1", "2", "3", "4", "5", "6"]} />,
      },
    },
  ],
  related: ["select", "checkbox", "entity-combobox", "user-picker", "combobox-shell"],
};

function LanguageInMenu() {
  const { t } = useLocale();
  return (
    <AccountMenuDemo label={t("language")}>
      <LanguageMenuItems />
    </AccountMenuDemo>
  );
}

function LanguageNames({ translated = false }: { translated?: boolean }) {
  const { language } = useLocale();
  const names = new Intl.DisplayNames(intlLocales(language), { type: "language" });
  return (
    <ul className="w-full max-w-48 divide-y rounded-control border text-sm">
      {LANGS.map((code) => (
        <li key={code} className="px-3 py-2">
          {translated ? names.of(code) : languageName(code)}
        </li>
      ))}
    </ul>
  );
}

export const LANGUAGE_SELECT_DOC: ComponentDoc = {
  purpose: "dsDocLanguageSelectPurpose",
  usage: "dsDocLanguageSelectUsage",
  accessibility: "dsDocLanguageSelectA11y",
  preview: <PublicBar />,
  variantNotes: [
    {
      label: "LanguageSelect",
      title: "dsVariantLanguageBar",
      text: "dsVariantLanguageBarText",
      demo: <LanguageSelect />,
    },
    {
      label: "LanguageMenuItems",
      title: "dsVariantLanguageMenu",
      text: "dsVariantLanguageMenuText",
      demo: <LanguageInMenu />,
    },
  ],
  props: [],
  guidelines: [
    {
      rule: "dsRuleLanguageOwnName",
      why: "dsRuleLanguageOwnNameWhy",
      do: { text: "dsRuleLanguageOwnNameDo", demo: <LanguageNames /> },
      dont: { text: "dsRuleLanguageOwnNameDont", demo: <LanguageNames translated /> },
    },
  ],
  related: ["select", "writing-language-menu", "theme-toggle", "dropdown-menu"],
};

function TimezoneDemo({ initial }: { initial: string }) {
  const { t } = useLocale();
  return (
    <Field label={t("timezoneLabel")}>
      {({ id }) => (
        <Held initial={initial}>
          {(value, setValue) => <TimezonePicker id={id} value={value} onChange={setValue} />}
        </Held>
      )}
    </Field>
  );
}

const ZONES = [
  "Europe/Madrid",
  "Atlantic/Canary",
  "America/Mexico_City",
  "Asia/Tokyo",
  "UTC",
] as const;

function OffsetField() {
  const { t } = useLocale();
  return (
    <Field label={t("timezoneLabel")}>{(field) => <Input {...field} defaultValue="GMT+1" />}</Field>
  );
}

export const TIMEZONE_PICKER_DOC: ComponentDoc = {
  purpose: "dsDocTimezonePickerPurpose",
  usage: "dsDocTimezonePickerUsage",
  accessibility: "dsDocTimezonePickerA11y",
  playground: ({ value }) => <TimezoneDemo key={String(value)} initial={String(value)} />,
  preview: (
    <InForm before={<SampleEventField />} submit="saveChanges">
      <TimezoneDemo initial="Europe/Madrid" />
    </InForm>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label={'value=""'}>
        <TimezoneDemo initial="" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    { ...requiredProp("value", "string", "dsPropTimezonePickerValue"), values: ZONES },
    requiredProp("onChange", "(value: string) => void", "dsPropSelectOnvaluechange"),
    ...FIELD_ID_PROPS,
  ],
  guidelines: [
    {
      rule: "dsRuleTimezonePlace",
      why: "dsRuleTimezonePlaceWhy",
      do: { text: "dsRuleTimezonePlaceDo", demo: <TimezoneDemo initial="Europe/Madrid" /> },
      dont: { text: "dsRuleTimezonePlaceDont", demo: <OffsetField /> },
    },
  ],
  related: ["select", "datetime-input", "entity-combobox", "combobox-shell"],
};

type SendTime = "now" | "later";

function RadioGroupDemo({
  descriptions = false,
  icons = false,
  lockedOption = false,
  ...props
}: {
  descriptions?: boolean;
  icons?: boolean;
  lockedOption?: boolean;
} & Partial<
  Pick<
    React.ComponentProps<typeof RadioGroup<SendTime>>,
    "label" | "showLabel" | "variant" | "size" | "layout" | "disabled"
  >
>) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-md">
      <Held<SendTime> initial="now">
        {(value, setValue) => (
          <RadioGroup
            label={t("designSystemSampleChoice")}
            showLabel
            value={value}
            onValueChange={setValue}
            {...props}
          >
            <RadioOption
              value="now"
              icon={icons ? BellIcon : undefined}
              label={t("designSystemSampleChoiceNow")}
              description={descriptions && t("designSystemSampleChoiceNowBody")}
            />
            <RadioOption
              value="later"
              icon={icons ? CalendarIcon : undefined}
              label={t("designSystemSampleChoiceLater")}
              description={descriptions && t("designSystemSampleChoiceLaterBody")}
              disabled={lockedOption}
            />
          </RadioGroup>
        )}
      </Held>
    </div>
  );
}

function RadioAsViewSwitch() {
  const { t } = useLocale();
  return (
    <Held initial="list">
      {(value, setValue) => (
        <RadioGroup
          label={t("scheduleView")}
          layout="inline"
          value={value}
          onValueChange={setValue}
        >
          <RadioOption value="list" label={t("scheduleList")} />
          <RadioOption value="calendar" label={t("scheduleCalendar")} />
        </RadioGroup>
      )}
    </Held>
  );
}

function RangeSample({ kind }: { kind: "good" | "overlap" | "unsorted" }) {
  const { t } = useLocale();
  const ranges = {
    good: ["dsSampleRange1", "dsSampleRange2", "dsSampleRange3"],
    overlap: ["dsSampleRange1", "dsSampleRange2Bad", "dsSampleRange3Bad"],
    unsorted: ["dsSampleRange3", "dsSampleRange1", "dsSampleRange2"],
  } as const satisfies Record<string, readonly MessageKey[]>;
  return (
    <Held<string | null> initial={null}>
      {(value, setValue) => (
        <RadioGroup label={t("dsSampleTeamSize")} showLabel value={value} onValueChange={setValue}>
          {ranges[kind].map((range) => (
            <RadioOption key={range} value={range} label={t(range)} />
          ))}
        </RadioGroup>
      )}
    </Held>
  );
}

function FoodQuestion({ preset = false, failed = false }: { preset?: boolean; failed?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-md">
      <Held<"none" | "some" | null> initial={preset ? "none" : null}>
        {(value, setValue) => (
          <RadioGroup
            label={t("dietaryRestrictions")}
            showLabel
            required
            error={failed && !value ? t("onboardingDietaryChoose") : undefined}
            variant="card"
            value={value}
            onValueChange={setValue}
          >
            <RadioOption
              value="none"
              label={t("onboardingDietaryNone")}
              description={t("onboardingDietaryNoneBody")}
            />
            <RadioOption
              value="some"
              label={t("onboardingDietarySome")}
              description={t("onboardingDietarySomeBody")}
            />
          </RadioGroup>
        )}
      </Held>
    </div>
  );
}

function SwatchDemo() {
  const { t } = useLocale();
  return (
    <Held initial="dark">
      {(value, setValue) => (
        <RadioGroup
          label={t("campaignDesignColor")}
          showLabel
          layout="inline"
          value={value}
          onValueChange={setValue}
        >
          <RadioSwatch value="dark" label={t("brandColorDark")} background="var(--foreground)" />
          <RadioSwatch value="light" label={t("brandColorLight")} background="var(--background)" />
          <RadioSwatch value="sky" label={t("brandColorSky")} background="var(--accent)" />
        </RadioGroup>
      )}
    </Held>
  );
}

export const RADIO_GROUP_DOC: ComponentDoc = {
  purpose: "dsDocRadioGroupPurpose",
  usage: "dsDocRadioGroupUsage",
  accessibility: "dsDocRadioGroupA11y",
  playground: (values) => (
    <RadioGroupDemo
      descriptions
      label={String(values.label)}
      showLabel={values.showLabel === true}
      variant={values.variant as "list" | "card"}
      layout={values.layout as "stack" | "inline" | "grid"}
      disabled={values.disabled === true}
    />
  ),
  preview: (
    <Preview>
      <RadioGroupDemo />
    </Preview>
  ),
  variantNotes: [
    { label: "list", text: "dsVariantRadioList" },
    { label: "card", text: "dsVariantRadioCard" },
    { label: 'card, size="lg"', text: "dsPropRadioGroupSize" },
    { label: "RadioSwatch", text: "dsVariantRadioSwatch" },
  ],
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="card">
        <RadioGroupDemo variant="card" descriptions />
      </MatrixRow>
      <MatrixRow label={'card, size="lg", icon'}>
        <RadioGroupDemo variant="card" size="lg" descriptions icons />
      </MatrixRow>
      <MatrixRow label={'layout="grid"'}>
        <RadioGroupDemo variant="card" layout="grid" />
      </MatrixRow>
      <MatrixRow label={'layout="inline"'}>
        <RadioGroupDemo layout="inline" />
      </MatrixRow>
      <MatrixRow label="RadioSwatch">
        <SwatchDemo />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="disabled">
        <RadioGroupDemo disabled />
      </MatrixRow>
      <MatrixRow label="RadioOption disabled">
        <RadioGroupDemo lockedOption />
      </MatrixRow>
      <MatrixRow label="required">
        <FoodQuestion />
      </MatrixRow>
      <MatrixRow label="error">
        <FoodQuestion failed />
      </MatrixRow>
    </Preview>
  ),
  props: [
    {
      ...requiredProp("label", "ReactNode", "dsPropRadioGroupLabel"),
      sample: "designSystemSampleChoice",
    },
    booleanProp("showLabel", "dsPropRadioGroupShowLabel"),
    requiredProp("value", "string | number | null", "dsPropRadioGroupValue"),
    requiredProp("onValueChange", "(value: V) => void", "dsPropRadioGroupChange"),
    {
      name: "variant",
      type: '"list" | "card"',
      values: ["list", "card"],
      default: '"list"',
      description: "dsPropRadioGroupVariant",
    },
    prop("size", '"default" | "lg"', "dsPropRadioGroupSize", '"default"'),
    {
      name: "layout",
      type: '"stack" | "inline" | "grid"',
      values: ["stack", "inline", "grid"],
      default: '"stack"',
      description: "dsPropRadioGroupLayout",
    },
    booleanProp("disabled", "dsPropDisabled"),
    { ...booleanProp("required", "dsPropRequiredMark"), fixed: true },
    prop("error", "ReactNode", "dsPropGroupError"),
    prop("name", "string", "dsPropRadioGroupName"),
    prop("className / labelClassName", "string", "dsPropClassName"),
    requiredProp("RadioOption value", "string | number", "dsPropRadioOptionValue"),
    requiredProp("RadioOption label", "ReactNode", "dsPropRadioOptionLabel"),
    prop("RadioOption description", "ReactNode", "dsPropRadioOptionDescription"),
    prop("RadioOption icon", "Icon", "dsPropRadioOptionIcon"),
    { ...booleanProp("RadioOption disabled", "dsPropRadioOptionDisabled"), fixed: true },
    requiredProp("RadioSwatch value", "string | number", "dsPropRadioOptionValue"),
    requiredProp("RadioSwatch label", "string", "dsPropRadioSwatchLabel"),
    requiredProp("RadioSwatch background", "string", "dsPropRadioSwatchBackground"),
  ],
  guidelines: [
    {
      do: { text: "dsDocRadioGroupDo1", demo: <RadioGroupDemo variant="card" descriptions /> },
      dont: { text: "dsDocRadioGroupDont1", demo: <RadioAsViewSwitch /> },
    },
    {
      rule: "dsRuleRadioPreset",
      why: "dsRuleRadioPresetWhy",
      do: { text: "dsRuleRadioPresetDo", demo: <FoodQuestion /> },
      dont: { text: "dsRuleRadioPresetDont", demo: <FoodQuestion preset /> },
    },
  ],
  writing: [
    {
      rule: "dsRuleRadioOrder",
      why: "dsRuleRadioOrderWhy",
      do: { text: "dsRuleRadioOrderDo", demo: <RangeSample kind="good" /> },
      dont: { text: "dsRuleRadioOrderDont", demo: <RangeSample kind="unsorted" /> },
    },
    {
      rule: "dsRuleRadioRanges",
      do: { text: "dsRuleRadioRangesDo", demo: <RangeSample kind="good" /> },
      dont: { text: "dsRuleRadioRangesDont", demo: <RangeSample kind="overlap" /> },
    },
  ],
  related: ["select", "segmented-control", "checkbox", "form-rows"],
};

function MarkdownDemo({
  id,
  bare = false,
  writeOnly = false,
}: {
  id: string;
  bare?: boolean;
  writeOnly?: boolean;
}) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-xl">
      <Held initial={t("designSystemSampleMarkdown")}>
        {(value, setValue) => (
          <MarkdownField
            id={id}
            label={t("designSystemSampleDescription")}
            value={value}
            onChange={setValue}
            bare={bare}
            writeOnly={writeOnly}
          />
        )}
      </Held>
    </div>
  );
}

function MarkdownLanguagesDemo() {
  const { language } = useLocale();
  return <MarkdownLanguages key={language} />;
}

function MarkdownLanguages() {
  const { t, language } = useLocale();
  const [writing, setWriting] = useState<Language>(language);
  const [text, setText] = useState<Record<Language, string>>({
    es: "",
    gl: "",
    en: "",
    [language]: t("designSystemSampleMarkdown"),
  });
  return (
    <div className="w-full max-w-xl">
      <MarkdownField
        id="ds-markdown-languages"
        label={t("designSystemSampleDescription")}
        value={text[writing]}
        onChange={(value) => setText((current) => ({ ...current, [writing]: value }))}
        placeholder={t("designSystemSampleNote")}
        action={
          <WritingLanguageMenu
            writing={writing}
            onWriting={setWriting}
            filled={new Set(LANGS.filter((language) => text[language].trim()))}
          />
        }
      />
    </div>
  );
}

function MarkdownPlayground({ values }: { values: PlaygroundValues }) {
  return (
    <div className="w-full max-w-xl">
      <Held initial="">
        {(value, setValue) => (
          <MarkdownField
            id="ds-markdown-playground"
            label={String(values.label)}
            placeholder={String(values.placeholder)}
            bare={values.bare === true}
            writeOnly={values.writeOnly === true}
            value={value}
            onChange={setValue}
          />
        )}
      </Held>
    </div>
  );
}

function RawMarks() {
  const { t } = useLocale();
  return (
    <Field label={t("designSystemSampleDescription")} className="max-w-xl">
      {(field) => <Textarea {...field} rows={8} defaultValue={t("designSystemSampleMarkdown")} />}
    </Field>
  );
}

export const MARKDOWN_FIELD_DOC: ComponentDoc = {
  purpose: "dsDocMarkdownFieldPurpose",
  usage: "dsDocMarkdownFieldUsage",
  accessibility: "dsDocMarkdownFieldA11y",
  playground: (values) => <MarkdownPlayground values={values} />,
  preview: (
    <Preview>
      <MarkdownDemo id="ds-markdown" />
    </Preview>
  ),
  variantNotes: [
    {
      label: "action",
      title: "dsVariantMarkdownAction",
      text: "dsVariantMarkdownActionText",
      demo: <MarkdownLanguagesDemo />,
    },
    {
      label: "bare",
      title: "dsVariantMarkdownBare",
      text: "dsVariantMarkdownBareText",
      demo: <MarkdownDemo id="ds-markdown-bare" bare />,
    },
  ],
  props: [
    requiredProp("id", "string", "dsPropMarkdownFieldId"),
    {
      ...requiredProp("label", "string", "dsPropMarkdownFieldLabel"),
      sample: "designSystemSampleDescription",
    },
    requiredProp("value", "string", "dsPropMarkdownFieldValue"),
    requiredProp("onChange", "(value: string) => void", "dsPropSelectOnvaluechange"),
    {
      ...prop("placeholder", "string", "dsPropPlaceholder"),
      sample: "dsSampleMarkdownPlaceholder",
    },
    prop("action", "ReactNode", "dsPropMarkdownFieldAction"),
    booleanProp("bare", "dsPropMarkdownFieldBare"),
    booleanProp("writeOnly", "dsPropMarkdownFieldWriteOnly"),
    { name: "textBox", type: "Pick<TextareaProps>", description: "dsPropMarkdownFieldTextBox" },
  ],
  guidelines: [
    {
      rule: "dsRuleMarkdownPreview",
      why: "dsRuleMarkdownPreviewWhy",
      do: { text: "dsRuleMarkdownPreviewDo", demo: <MarkdownDemo id="ds-markdown-do" /> },
      dont: { text: "dsRuleMarkdownPreviewDont", demo: <RawMarks /> },
    },
    {
      rule: "dsRuleMarkdownWriteOnly",
      why: "dsRuleMarkdownWriteOnlyWhy",
      do: {
        text: "dsRuleMarkdownWriteOnlyDo",
        demo: <MarkdownDemo id="ds-markdown-write-only-do" writeOnly />,
      },
      dont: {
        text: "dsRuleMarkdownWriteOnlyDont",
        demo: <MarkdownDemo id="ds-markdown-write-only-dont" />,
      },
    },
  ],
  related: ["textarea", "markdown", "writing-language-menu", "multilingual-input"],
};

function FormRowsDemo({ variant }: { variant: "grouped" | "settings" }) {
  const { t } = useLocale();
  const [on, setOn] = useState(true);
  const [copy, setCopy] = useState(true);
  const [note, setNote] = useState("hackOS");
  const [editing, setEditing] = useState(false);
  const id = `rows-${variant}`;
  return (
    <div className="w-full max-w-xl">
      <FormRowsVariant value={variant}>
        <RowGroup title={t("propertiesTitle")}>
          <FieldRow id={`${id}-email`} label={t("email")}>
            <Input id={`${id}-email`} type="email" defaultValue="ada@example.com" />
          </FieldRow>
          <SwitchRow
            icon={BellIcon}
            label={t("designSystemSampleSwitch")}
            hint={t("designSystemSampleSwitchHint")}
            checked={on}
            onCheckedChange={setOn}
          />
          <SummaryRow
            id={`${id}-summary`}
            icon={CalendarIcon}
            label={t("designSystemSampleDescription")}
            value={note}
            onOpen={() => setEditing(true)}
          />
          <ChoiceRow
            type="checkbox"
            label={t("designSystemSampleCheckbox")}
            checked={copy}
            onChange={(event) => setCopy(event.target.checked)}
          />
        </RowGroup>
      </FormRowsVariant>
      <Modal
        open={editing}
        onOpenChange={setEditing}
        size="sm"
        title={t("designSystemSampleDescription")}
      >
        <Input
          aria-label={t("designSystemSampleDescription")}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Modal>
    </div>
  );
}

function FormRowsPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-xl">
      <FormRowsVariant value={values["FormRowsVariant value"] as "grouped" | "settings"}>
        <RowGroup title={String(values["RowGroup title"])}>
          <FieldRow
            id="rows-playground"
            label={t("email")}
            hint={String(values["FieldRow hint"])}
            error={String(values["FieldRow error"])}
          >
            <Input id="rows-playground" type="email" defaultValue="ada@" />
          </FieldRow>
          <Held<boolean> initial>
            {(on, setOn) => (
              <SwitchRow
                label={t("designSystemSampleSwitch")}
                hint={String(values["SwitchRow hint"])}
                plain={values["SwitchRow plain"] === true}
                disabled={values["SwitchRow disabled"] === true}
                checked={on}
                onCheckedChange={setOn}
              />
            )}
          </Held>
        </RowGroup>
      </FormRowsVariant>
    </div>
  );
}

function RowStates() {
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [answer, setAnswer] = useState<SendTime | null>(null);
  return (
    <Preview className="block space-y-6">
      <div className="max-w-xl">
        <RowGroup title={t("propertiesTitle")}>
          <FieldRow
            id="rows-error"
            label={t("email")}
            required
            error={email ? undefined : t("designSystemSampleError")}
          >
            <Input
              id="rows-error"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FieldRow>
          <SwitchRow
            label={t("designSystemSampleSwitch")}
            disabled
            checked={false}
            onCheckedChange={() => undefined}
          />
        </RowGroup>
      </div>
      <div className="max-w-xl space-y-2">
        <RowGroup title={t("designSystemSampleChoice")}>
          {(["now", "later"] as const).map((value) => (
            <ChoiceRow
              key={value}
              type="radio"
              name="rows-answer"
              label={t(
                value === "now" ? "designSystemSampleChoiceNow" : "designSystemSampleChoiceLater",
              )}
              checked={answer === value}
              onChange={() => setAnswer(value)}
            />
          ))}
        </RowGroup>
        {!answer && <FieldError>{t("designSystemSamplePickError")}</FieldError>}
      </div>
      <MatrixRow label="CheckboxRow">
        <Held<boolean> initial={false}>
          {(on, setOn) => (
            <CheckboxRow
              label={t("designSystemSampleSwitch")}
              hint={t("designSystemSampleSwitchHint")}
              checked={on}
              onCheckedChange={setOn}
            />
          )}
        </Held>
      </MatrixRow>
    </Preview>
  );
}

function RowHintGuideline({ hint }: { hint: MessageKey }) {
  const { t } = useLocale();
  return (
    <div className="w-full">
      <RowGroup>
        <Held<boolean> initial>
          {(on, setOn) => (
            <SwitchRow
              label={t("designSystemSampleSwitch")}
              hint={t(hint)}
              checked={on}
              onCheckedChange={setOn}
            />
          )}
        </Held>
      </RowGroup>
    </div>
  );
}

export const FORM_ROWS_DOC: ComponentDoc = {
  purpose: "dsDocFormRowsPurpose",
  usage: "dsDocFormRowsUsage",
  accessibility: "dsDocFormRowsA11y",
  playground: (values) => <FormRowsPlayground values={values} />,
  preview: (
    <Preview className="block space-y-6">
      <FormRowsDemo variant="grouped" />
      <div className="max-w-xl">
        <Held initial={["Ada Lovelace"]}>
          {(value, setValue) => <GuestSpeakersField value={value} onChange={setValue} />}
        </Held>
      </div>
    </Preview>
  ),
  variantNotes: [
    { label: "grouped", text: "dsVariantRowsGrouped" },
    { label: "settings", text: "dsVariantRowsSettings" },
  ],
  variants: (
    <Preview>
      <FormRowsDemo variant="settings" />
    </Preview>
  ),
  states: <RowStates />,
  props: [
    {
      ...requiredProp("FormRowsVariant value", '"grouped" | "settings"', "dsPropFormRowsVariant"),
      values: ["grouped", "settings"],
    },
    {
      name: "RowGroup title",
      type: "string",
      sample: "propertiesTitle",
      description: "dsPropFormRowsTitle",
    },
    requiredProp("FieldRow id", "string", "dsPropFormRowsFieldId"),
    requiredProp("FieldRow label", "string", "dsPropFormRowsLabel"),
    {
      name: "FieldRow hint",
      type: "string",
      sample: "designSystemSampleInfoBody",
      description: "dsPropFormRowsHint",
    },
    {
      name: "FieldRow error",
      type: "string",
      sample: "invalidEmail",
      description: "dsPropFormRowsError",
    },
    requiredProp("SwitchRow label", "string", "dsPropFormRowsSwitch"),
    requiredProp(
      "SwitchRow checked / onCheckedChange",
      "boolean / (checked: boolean) => void",
      "dsPropSwitchCheckedDefaultchecked",
    ),
    {
      name: "SwitchRow hint",
      type: "string",
      sample: "designSystemSampleSwitchHint",
      description: "dsPropFormRowsHint",
    },
    prop("SwitchRow aside", "ReactNode", "dsPropFormRowsSwitchExtra"),
    booleanProp("SwitchRow plain", "dsPropFormRowsSwitchPlain"),
    booleanProp("SwitchRow disabled", "dsPropDisabled"),
    prop("SwitchRow id", "string", "dsPropFormRowsSwitchId"),
    prop("SwitchRow className / labelClassName", "string", "dsPropClassName"),
    requiredProp("SummaryRow id", "string", "dsPropFormRowsSummaryId"),
    requiredProp("SummaryRow label", "string", "dsPropFormRowsLabel"),
    requiredProp("SummaryRow icon", "Icon", "dsPropFormRowsIcon"),
    requiredProp("SummaryRow onOpen", "() => void", "dsPropFormRowsOpen"),
    prop("SummaryRow value", "string", "dsPropFormRowsSummaryValue"),
    { ...booleanProp("SummaryRow muted", "dsPropFormRowsMuted"), fixed: true },
    prop("SummaryRow error", "string", "dsPropFormRowsError"),
    requiredProp("ChoiceRow label", "string", "dsPropFormRowsLabel"),
    { ...requiredProp("ChoiceRow checked", "boolean", "dsPropFormRowsChoice"), fixed: true },
    prop("ChoiceRow hint", "string", "dsPropFormRowsHint"),
    prop("ChoiceRow …input attributes", "ComponentProps<input>", "dsPropFormRowsChoiceRest"),
    { ...booleanProp("FieldRow required", "dsPropRequiredMark"), fixed: true },
    requiredProp("CheckboxRow label", "string", "dsPropFormRowsCheckbox"),
    requiredProp(
      "CheckboxRow checked / onCheckedChange",
      "boolean / (checked: boolean) => void",
      "dsPropSwitchCheckedDefaultchecked",
    ),
    prop("CheckboxRow hint", "string", "dsPropFormRowsHint"),
    prop("CheckboxRow aside", "ReactNode", "dsPropFormRowsSwitchExtra"),
    prop("Row icon / SwitchRow icon", "Icon", "dsPropFormRowsIcon"),
    prop("Row marker", "ReactNode", "dsPropFormRowsMarker"),
    prop("Row error / errorId", "string", "dsPropFormRowsRowError"),
    prop("Row className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocFormRowsDo1",
        demo: <RowHintGuideline hint="designSystemSampleSwitchHint" />,
      },
      dont: {
        text: "dsDocFormRowsDont1",
        demo: <RowHintGuideline hint="designSystemSampleSwitchEcho" />,
      },
    },
    {
      rule: "dsRuleAppRows",
      why: "dsRuleAppRowsWhy",
      do: { text: "dsRuleAppRowsDo" },
      dont: { text: "dsRuleAppRowsDont" },
    },
  ],
  related: [
    "input",
    "switch",
    "form",
    "label",
    "checkbox",
    "radio-group",
    "field-error",
    "form-columns",
  ],
};

function FormDemo({ state }: { state?: "error" | "submitting" }) {
  const { t } = useLocale();
  const sending = state === "submitting";
  const form = useAppForm<{ name: string; email: string }>({
    defaultValues: {
      name: state ? "Ada Lovelace" : "",
      email: sending ? "ada@example.com" : state ? "ada@" : "",
    },
    errors:
      state === "error" ? { email: { type: "pattern", message: t("invalidEmail") } } : undefined,
  });
  return (
    <Form {...form}>
      <form
        noValidate
        className="w-full max-w-sm space-y-4"
        onSubmit={form.handleSubmit(() => toast.success(t("saved")))}
      >
        <FormField
          control={form.control}
          name="name"
          rules={{ required: t("designSystemSampleError") }}
          render={({ field }) => (
            <FormItem>
              <FormLabel required>{t("name")}</FormLabel>
              <FormControl>
                <Input {...field} disabled={sending} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="email"
          rules={{
            required: t("designSystemSampleError"),
            validate: (value) => isSimpleEmail(value) || t("invalidEmail"),
          }}
          render={({ field }) => (
            <FormItem>
              <FormLabel required>{t("email")}</FormLabel>
              <FormControl>
                <Input type="email" {...field} disabled={sending} />
              </FormControl>
              <FormDescription>{t("designSystemSampleEmailHint")}</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <SubmitButton pending={sending}>{t("designSystemSampleSave")}</SubmitButton>
      </form>
    </Form>
  );
}

function ErrorPlace({ onTop = false }: { onTop?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-4 pb-3">
      {onTop && <ContextualError message={t("invalidEmail")} />}
      <Field label={t("name")} required>
        {(field) => <Input {...field} defaultValue="Ada Lovelace" />}
      </Field>
      <Field label={t("email")} required error={onTop ? undefined : t("invalidEmail")}>
        {(field) => <Input {...field} type="email" aria-invalid={!onTop} defaultValue="ada@" />}
      </Field>
    </div>
  );
}

function BrowserBubble() {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-2">
      <Field label={t("email")} required>
        {(field) => <Input {...field} type="email" />}
      </Field>
      <p className="w-fit rounded-control border bg-popover px-3 py-2 text-sm shadow-floating">
        {t("dsSampleBrowserBubble")}
      </p>
    </div>
  );
}

function MarkedFields({ optional = false }: { optional?: boolean }) {
  const { t } = useLocale();
  const phone = t("designSystemSamplePhone");
  return (
    <div className="w-full space-y-4">
      <Field label={t("name")} required={!optional}>
        {(field) => <Input {...field} />}
      </Field>
      <Field label={optional ? t("dsSampleOptionalLabel", { field: phone }) : phone}>
        {(field) => <Input {...field} type="tel" />}
      </Field>
    </div>
  );
}

export const FORM_DOC: ComponentDoc = {
  purpose: "dsDocFormPurpose",
  usage: "dsDocFormUsage",
  accessibility: "dsDocFormA11y",
  preview: (
    <Preview>
      <FormDemo />
    </Preview>
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="FormMessage">
        <FormDemo state="error" />
      </MatrixRow>
      <MatrixRow label="isSubmitting">
        <FormDemo state="submitting" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("Form …useAppForm()", "UseFormReturn<TValues>", "dsPropFormForm"),
    requiredProp("FormField name", "FieldPath<TValues>", "dsPropFormFieldName"),
    requiredProp(
      "FormField render",
      "({ field, fieldState, formState }) => ReactElement",
      "dsPropFormField",
    ),
    prop("FormField control", "Control<TValues>", "dsPropFormControl"),
    prop("FormField rules", "RegisterOptions", "dsPropFormRules"),
    prop("FormItem", "ComponentProps<div>", "dsPropFormItem"),
    prop("FormLabel", "ComponentProps<Label>", "dsPropFormLabel"),
    prop("FormControl", "one child element", "dsPropFormControlSlot"),
    prop("FormDescription", "ComponentProps<p>", "dsPropFormDescription"),
    prop("FormMessage", "ComponentProps<p>", "dsPropFormMessage"),
  ],
  guidelines: [
    {
      rule: "dsRuleFormErrorPlace",
      why: "dsRuleFormErrorPlaceWhy",
      do: { text: "dsRuleFormErrorPlaceDo", demo: <ErrorPlace /> },
      dont: { text: "dsRuleFormErrorPlaceDont", demo: <ErrorPlace onTop /> },
    },
    {
      rule: "dsRuleFormNoValidate",
      why: "dsRuleFormNoValidateWhy",
      do: { text: "dsRuleFormNoValidateDo", demo: <ErrorPlace /> },
      dont: { text: "dsRuleFormNoValidateDont", demo: <BrowserBubble /> },
    },
    {
      rule: "dsRuleFormRequired",
      why: "dsRuleFormRequiredWhy",
      do: { text: "dsRuleFormRequiredDo", demo: <MarkedFields /> },
      dont: { text: "dsRuleFormRequiredDont", demo: <MarkedFields optional /> },
    },
    {
      rule: "dsRuleAuthEmpty",
      why: "dsRuleAuthEmptyWhy",
      do: { text: "dsRuleAuthEmptyDo" },
      dont: { text: "dsDocAuthFieldsDont1" },
    },
  ],
  related: ["form-rows", "input", "submit-button", "label", "field-error"],
};
