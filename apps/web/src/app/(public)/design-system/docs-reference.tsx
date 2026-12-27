"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useId, useState } from "react";
import { Disclosure } from "@/components/common/disclosure-button";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { InfoHint } from "@/components/common/info-hint";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
import { LANGS, languageName, type MessageKey, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import type { Language } from "@/lib/types";
import { Field, FieldStates, Held } from "./doc-field";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { ROW_HOVER_RULE } from "./row-hover-rule";
import { SAMPLE_PEOPLE } from "./samples";

const _NOOP = () => {};

function LabelDemo({ label = "email" }: { label?: MessageKey }) {
  const { t } = useLocale();
  return (
    <Field label={t(label)}>
      {(field) => <Input {...field} type="email" placeholder={t("emailPlaceholder")} />}
    </Field>
  );
}

function LabelStates() {
  const { t } = useLocale();
  const id = useId();
  return (
    <Preview className="block space-y-4">
      {[false, true].map((disabled) => (
        <MatrixRow key={String(disabled)} label={disabled ? "peer disabled" : "default"}>
          <div className="flex items-center gap-2">
            <Checkbox id={`${id}-${disabled}`} disabled={disabled} />
            <Label htmlFor={`${id}-${disabled}`} className="font-normal">
              {t("designSystemSampleCheckbox")}
            </Label>
          </div>
        </MatrixRow>
      ))}
      <MatrixRow label="required">
        <Field label={t("email")} required>
          {(field) => <Input {...field} type="email" />}
        </Field>
      </MatrixRow>
    </Preview>
  );
}

export const LABEL_DOC: ComponentDoc = {
  purpose: "dsDocLabelPurpose",
  usage: "dsDocLabelUsage",
  accessibility: "dsDocLabelA11y",
  preview: (
    <Preview>
      <LabelDemo />
    </Preview>
  ),
  states: <LabelStates />,
  props: [
    prop("htmlFor", "string", "dsPropLabelHtmlfor"),
    prop("children", "ReactNode", "dsPropLabelChildren"),
    { ...booleanProp("required", "dsPropLabelRequired"), fixed: true },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocLabelDo1", demo: <LabelDemo /> },
      dont: { text: "dsDocLabelDont1", demo: <LabelDemo label="designSystemSampleLongLabel" /> },
    },
  ],
  related: ["input", "form-rows", "form", "checkbox", "field-error"],
};

/** A heading that folds its group, as in the role editor. */
function CollapsibleDemo({
  disabled = false,
  trailing,
}: {
  disabled?: boolean;
  trailing?: React.ReactNode;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(true);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
      className="w-full max-w-sm border-y"
    >
      <CollapsibleTrigger trailing={trailing}>{t("designSystemSamplePeople")}</CollapsibleTrigger>
      <CollapsibleContent className="border-t py-2">
        <p className="text-sm">{t("designSystemSampleDetail")}</p>
      </CollapsibleContent>
    </Collapsible>
  );
}

function PeopleHint() {
  const { t } = useLocale();
  return <InfoHint label={t("designSystemSamplePeople")}>{t("designSystemSampleDetail")}</InfoHint>;
}

function IndentedHeading() {
  const { t } = useLocale();
  return (
    <div inert className="w-full max-w-sm border-y">
      <div className="flex min-h-10 items-center justify-between px-6 type-label text-muted-foreground">
        {t("designSystemSamplePeople")}
        <CaretDownIcon aria-hidden="true" className="size-4 rotate-180" />
      </div>
      <p className="list-row border-t py-2 text-sm">{t("designSystemSampleDetail")}</p>
    </div>
  );
}

function CollapsibleSample({ label }: { label: MessageKey }) {
  const { t } = useLocale();
  return (
    <Disclosure label={t(label)} className="w-full max-w-sm">
      <p className="text-sm">{t("designSystemSampleDetail")}</p>
    </Disclosure>
  );
}

export const COLLAPSIBLE_DOC: ComponentDoc = {
  purpose: "dsDocCollapsiblePurpose",
  usage: "dsDocCollapsibleUsage",
  accessibility: "dsDocCollapsibleA11y",
  preview: (
    <Preview>
      <CollapsibleSample label="designSystemSampleShowDetails" />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-3">
      <MatrixRow label="Disclosure">
        <CollapsibleSample label="designSystemSampleShowDetails" />
      </MatrixRow>
      <MatrixRow label="CollapsibleTrigger">
        <CollapsibleDemo />
      </MatrixRow>
      <MatrixRow label="trailing">
        <CollapsibleDemo trailing={<PeopleHint />} />
      </MatrixRow>
    </Preview>
  ),
  playground: ({ disabled }) => <CollapsibleDemo disabled={Boolean(disabled)} />,
  props: [
    requiredProp("Disclosure label", "ReactNode", "dsPropDisclosureLabel"),
    requiredProp("Disclosure children", "ReactNode", "dsPropDisclosureChildren"),
    { name: "open", type: "boolean", description: "dsPropOverlayOpen", fixed: true },
    prop("onOpenChange", "(open: boolean) => void", "dsPropOverlayOnOpenChange"),
    {
      ...booleanProp("defaultOpen", "dsPropOverlayDefaultOpen"),
      fixed: true,
    },
    booleanProp("disabled", "dsPropCollapsibleDisabled"),
    requiredProp("CollapsibleTrigger children", "ReactNode", "dsPropDisclosureLabel"),
    prop("CollapsibleTrigger trailing", "ReactNode", "dsPropCollapsibleTrailing"),
  ],
  guidelines: [
    ROW_HOVER_RULE,
    {
      rule: "dsCollapsibleRuleEdge",
      why: "dsCollapsibleRuleEdgeWhy",
      do: { text: "dsCollapsibleRuleEdgeDo", demo: <CollapsibleDemo /> },
      dont: { text: "dsCollapsibleRuleEdgeDont", demo: <IndentedHeading /> },
    },
    {
      do: {
        text: "dsDocCollapsibleDo1",
        demo: <CollapsibleSample label="designSystemSampleShowDetails" />,
      },
      dont: {
        text: "dsDocCollapsibleDont1",
        demo: <CollapsibleSample label="designSystemSampleMoreShort" />,
      },
    },
  ],
  related: ["disclosure", "disclosure-button", "page-section"],
};

const PEOPLE: UserOption[] = SAMPLE_PEOPLE.map((person) => {
  const [name, ...surname] = person.name.split(" ");
  return { id: Number(person.id), email: person.email, name, surname: surname.join(" ") };
});

const searchPeople = async (query: string) =>
  PEOPLE.filter((person) =>
    normalizeSearchText(`${person.name} ${person.surname} ${person.email}`).includes(
      normalizeSearchText(query),
    ),
  );

function UserPickerDemo({
  label = "columnPerson",
  ...props
}: { label?: MessageKey } & Partial<React.ComponentProps<typeof UserPicker>>) {
  const { t } = useLocale();
  return (
    <Field label={t(label)}>
      {(field) => (
        <Held initial="">
          {(value, setValue) => (
            <UserPicker
              {...field}
              value={value}
              onChange={setValue}
              search={searchPeople}
              {...props}
            />
          )}
        </Held>
      )}
    </Field>
  );
}

function PeopleSelect() {
  const { t } = useLocale();
  return (
    <Field label={t("columnPerson")}>
      {({ id }) => (
        <Select>
          <SelectTrigger id={id} className="w-full">
            <SelectValue placeholder={t("selectPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            {SAMPLE_PEOPLE.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {person.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export const USER_PICKER_DOC: ComponentDoc = {
  purpose: "dsDocUserPickerPurpose",
  usage: "dsDocUserPickerUsage",
  accessibility: "dsDocUserPickerA11y",
  preview: (
    <Preview>
      <UserPickerDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label="minQueryLength={2}">
        <UserPickerDemo minQueryLength={2} />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <FieldStates label="columnPerson" error="designSystemSamplePickError">
      {(field) => (
        <Held initial="">
          {(value, setValue) => (
            <UserPicker {...field} value={value} onChange={setValue} search={searchPeople} />
          )}
        </Held>
      )}
    </FieldStates>
  ),
  props: [
    requiredProp("value", "string", "dsPropUserPickerValue"),
    requiredProp(
      "onChange",
      "(value: string, user: UserOption | null) => void",
      "dsPropUserPickerChange",
    ),
    requiredProp("search", "(query: string) => Promise<UserOption[]>", "dsPropUserPickerSearch"),
    prop("minQueryLength", "number", "dsPropUserPickerMin", "0"),
    prop("placeholder", "string", "dsPropPickerPlaceholder"),
    booleanProp("disabled", "dsPropDisabled"),
    booleanProp("aria-invalid", "dsPropInvalid"),
    prop("onBlur", "() => void", "dsPropPickerBlur"),
    prop("id", "string", "dsPropFieldId"),
    prop("aria-labelledby / aria-describedby", "string", "dsPropFieldAria"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocUserPickerDo1", demo: <UserPickerDemo minQueryLength={2} /> },
      dont: { text: "dsDocUserPickerDont1", demo: <PeopleSelect /> },
    },
  ],
  related: ["entity-combobox", "multi-select", "combobox-shell"],
};

const ENTERPRISES = [
  "Acme",
  "Aurora Labs",
  "Bluefin",
  "Cobalt",
  "Globex",
  "Hooli",
  "Initech",
  "Meridian",
  "Nimbus",
  "Orbital",
  "Stark",
  "Umbrella",
  "Wayne",
].map((name, index) => ({ id: index + 1, name }));

function EntityComboboxDemo({
  count = ENTERPRISES.length,
  disabled,
  initial = "",
}: {
  count?: number;
  disabled?: boolean;
  initial?: string;
}) {
  const { t } = useLocale();
  return (
    <Field label={t("designSystemSampleCompany")}>
      {({ id }) => (
        <Held initial={initial}>
          {(value, setValue) => (
            <EntityCombobox
              id={id}
              options={ENTERPRISES.slice(0, count)}
              value={value}
              onChange={setValue}
              getId={(option) => option.id}
              getLabel={(option) => option.name}
              placeholder={t("selectEnterprisePlaceholder")}
              disabled={disabled}
            />
          )}
        </Held>
      )}
    </Field>
  );
}

const COMPANIES = ["Open Campus", "Northwind", "Contoso"];

function CompanyPicker({ required = false }: { required?: boolean }) {
  const { t } = useLocale();
  return (
    <Held initial={required ? "" : "Northwind"}>
      {(value, setValue) => (
        <Field label={t("designSystemSampleCompany")} required={required}>
          {(field) => (
            <EntityCombobox
              {...field}
              options={COMPANIES}
              value={value}
              onChange={setValue}
              getId={(company) => company}
              getLabel={(company) => company}
              placeholder={t("noEnterpriseAssigned")}
              noneLabel={required ? undefined : t("noEnterpriseAssigned")}
            />
          )}
        </Field>
      )}
    </Held>
  );
}

export const ENTITY_COMBOBOX_DOC: ComponentDoc = {
  purpose: "dsDocEntityComboboxPurpose",
  usage: "dsDocEntityComboboxUsage",
  accessibility: "dsDocEntityComboboxA11y",
  preview: (
    <Preview>
      <EntityComboboxDemo />
    </Preview>
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="value">
        <EntityComboboxDemo initial="5" />
      </MatrixRow>
      <MatrixRow label="disabled">
        <EntityComboboxDemo initial="5" disabled />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("options", "T[]", "dsPropEntityComboboxOptions"),
    requiredProp("value", "string", "dsPropEntityComboboxValue"),
    requiredProp("onChange", "(value: string) => void", "dsPropSelectOnvaluechange"),
    requiredProp("getId", "(option: T) => string | number", "dsPropEntityComboboxGetId"),
    requiredProp("getLabel", "(option: T) => string", "dsPropEntityComboboxGetLabel"),
    prop("placeholder", "string", "dsPropPickerPlaceholder"),
    prop("searchPlaceholder", "string", "dsPropPickerSearchPlaceholder"),
    prop("emptyText", "string", "dsPropPickerEmpty"),
    prop("noneLabel", "string", "dsPropEntityComboboxNone"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("id", "string", "dsPropFieldId"),
    prop("aria-labelledby / aria-describedby", "string", "dsPropFieldAria"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocEntityComboboxDo1", demo: <EntityComboboxDemo /> },
      dont: { text: "dsDocEntityComboboxDont1", demo: <EntityComboboxDemo count={3} /> },
    },
    {
      rule: "dsRuleComboboxNone",
      why: "dsRuleComboboxNoneWhy",
      do: { text: "dsRuleComboboxNoneDo", demo: <CompanyPicker /> },
      dont: { text: "dsRuleComboboxNoneDont", demo: <CompanyPicker required /> },
    },
  ],
  related: ["user-picker", "select", "multi-select", "timezone-picker", "combobox-shell"],
};

const TITLE = { es: "Inauguración", gl: "", en: "Opening" };

function MultilingualDemo() {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-md space-y-4">
      <Held initial={TITLE}>
        {(value, setValue) => (
          <MultilingualInput label={t("titleLabel")} value={value} onChange={setValue} />
        )}
      </Held>
      <Held initial={{ es: "", gl: "", en: "" }}>
        {(value, setValue) => (
          <MultilingualInput
            label={t("descriptionLabel")}
            textarea
            required
            hint={
              <InfoHint label={t("designSystemSampleInfoLabel")}>
                {t("designSystemSampleInfoBody")}
              </InfoHint>
            }
            value={value}
            onChange={setValue}
          />
        )}
      </Held>
    </div>
  );
}

function MultilingualPlayground({ values }: { values: PlaygroundValues }) {
  return (
    <div className="w-full max-w-md">
      <Held initial={TITLE}>
        {(value, setValue) => (
          <MultilingualInput
            key={String(values.initialLanguage)}
            label={String(values.label)}
            hideLabel={values.hideLabel === true}
            textarea={values.textarea === true}
            required={values.required === true}
            disabled={values.disabled === true}
            initialLanguage={values.initialLanguage as Language}
            value={value}
            onChange={setValue}
          />
        )}
      </Held>
    </div>
  );
}

function MultilingualStates() {
  const { t } = useLocale();
  const id = useId();
  return (
    <Preview className="block space-y-6">
      <MatrixRow label="hideLabel">
        <div className="w-full max-w-md">
          <Held initial={TITLE}>
            {(value, setValue) => (
              <MultilingualInput
                label={t("titleLabel")}
                hideLabel
                value={value}
                onChange={setValue}
              />
            )}
          </Held>
        </div>
      </MatrixRow>
      <MatrixRow label="errorId">
        <div className="w-full max-w-md space-y-2">
          <Held initial={{ es: "", gl: "", en: "" }}>
            {(value, setValue) => (
              <MultilingualInput
                label={t("titleLabel")}
                errorId={`${id}-error`}
                value={value}
                onChange={setValue}
              />
            )}
          </Held>
          <FieldError id={`${id}-error`}>{t("designSystemSampleError")}</FieldError>
        </div>
      </MatrixRow>
      <MatrixRow label="disabled">
        <div className="w-full max-w-md">
          <MultilingualInput
            label={t("titleLabel")}
            disabled
            value={TITLE}
            onChange={() => undefined}
          />
        </div>
      </MatrixRow>
    </Preview>
  );
}

function PerLanguageFields() {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-3">
      {LANGS.map((language) => (
        <Field key={language} label={`${t("titleLabel")} (${languageName(language)})`}>
          {(field) => <Input {...field} lang={language} defaultValue={TITLE[language]} />}
        </Field>
      ))}
    </div>
  );
}

function OneMultilingualField() {
  const { t } = useLocale();
  return (
    <div className="w-full">
      <Held initial={TITLE}>
        {(value, setValue) => (
          <MultilingualInput label={t("titleLabel")} value={value} onChange={setValue} />
        )}
      </Held>
    </div>
  );
}

function TwoMultilingualFields() {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-(--space-within-section)">
      <MultilingualInput label={t("name")} required value={TITLE} onChange={() => undefined} />
      <MultilingualInput label={t("locationLabel")} value={TITLE} onChange={() => undefined} />
    </div>
  );
}

function MenusBesideLabels() {
  const { t } = useLocale();
  const id = useId();
  return (
    <div inert className="w-full space-y-(--space-within-section)">
      {(["name", "locationLabel"] as const).map((label) => (
        <div key={label} className="space-y-2">
          <div className="flex items-center gap-2">
            <Label htmlFor={`${id}-${label}`} required={label === "name"}>
              {t(label)}
            </Label>
            <div className="-my-2">
              <WritingLanguageMenu writing="en" onWriting={() => undefined} filled={new Set()} />
            </div>
          </div>
          <Input id={`${id}-${label}`} aria-required={label === "name"} defaultValue={TITLE.en} />
        </div>
      ))}
    </div>
  );
}

function OfferedAfterSaving() {
  const { t } = useLocale();
  return (
    <div inert className="w-full space-y-(--space-within-section)">
      <p className="text-muted-foreground text-sm">{t("savedMissingTranslations")}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline">{t("later")}</Button>
        <Button>{t("saveTranslations")}</Button>
      </div>
    </div>
  );
}

function BlockedByLanguage() {
  const { t } = useLocale();
  const id = useId();
  return (
    <div inert className="w-full space-y-2">
      <MultilingualInput
        label={t("titleLabel")}
        errorId={`${id}-error`}
        value={TITLE}
        onChange={() => undefined}
      />
      <FieldError id={`${id}-error`}>{t("allLanguagesRequired")}</FieldError>
    </div>
  );
}

export const MULTILINGUAL_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocMultilingualPurpose",
  usage: "dsDocMultilingualUsage",
  accessibility: "dsDocMultilingualA11y",
  playground: (values) => <MultilingualPlayground values={values} />,
  preview: (
    <Preview>
      <MultilingualDemo />
    </Preview>
  ),
  states: <MultilingualStates />,
  props: [
    { ...requiredProp("label", "string", "dsPropMultilingualLabel"), sample: "titleLabel" },
    requiredProp("value", "I18nText", "dsPropMultilingualValue"),
    requiredProp("onChange", "(value: I18nText) => void", "dsPropMultilingualChange"),
    {
      name: "initialLanguage",
      type: '"es" | "gl" | "en"',
      values: ["es", "gl", "en"],
      description: "dsPropMultilingualInitialLanguage",
    },
    booleanProp("textarea", "dsPropMultilingualTextarea"),
    booleanProp("required", "dsPropMultilingualRequired"),
    prop("hint", "ReactNode", "dsPropMultilingualHint"),
    booleanProp("hideLabel", "dsPropMultilingualHideLabel"),
    booleanProp("disabled", "dsPropMultilingualDisabled"),
    prop("errorId", "string", "dsPropMultilingualErrorId"),
    prop("maxLength", "number", "dsPropMultilingualMaxLength"),
    prop("placeholder", "string", "dsPropPlaceholder"),
    prop("id", "string", "dsPropMultilingualId"),
    { ...booleanProp("autoFocus", "dsPropSearchFieldAutofocus"), fixed: true },
  ],
  guidelines: [
    {
      do: { text: "dsDocMultilingualDo1", demo: <OneMultilingualField /> },
      dont: { text: "dsDocMultilingualDont1", demo: <PerLanguageFields /> },
    },
    {
      rule: "dsRuleMultilingualMenu",
      why: "dsRuleMultilingualMenuWhy",
      do: { text: "dsRuleMultilingualMenuDo", demo: <TwoMultilingualFields /> },
      dont: { text: "dsRuleMultilingualMenuDont", demo: <MenusBesideLabels /> },
    },
    {
      rule: "dsRuleMultilingualSaved",
      why: "dsRuleMultilingualSavedWhy",
      do: { text: "dsRuleMultilingualSavedDo", demo: <OfferedAfterSaving /> },
      dont: { text: "dsRuleMultilingualSavedDont", demo: <BlockedByLanguage /> },
    },
  ],
  related: ["input", "textarea", "writing-language-menu", "markdown-field", "field-error"],
};
