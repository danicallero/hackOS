"use client";

import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { CalendarIcon } from "@phosphor-icons/react/dist/csr/Calendar";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { ChoiceCard, ChoiceGroup } from "@/components/common/choice-card";
import { DateTimeInput } from "@/components/common/datetime-input";
import {
  ChoiceRow,
  FieldError,
  FieldRow,
  FormRowsVariant,
  Row,
  RowGroup,
  SummaryRow,
  SwitchRow,
} from "@/components/common/form-rows";
import { LanguageSelect } from "@/components/common/language-select";
import { MarkdownField } from "@/components/common/markdown-field";
import { MultiSelect } from "@/components/common/multi-select";
import { PasswordInput } from "@/components/common/password-input";
import { SearchField } from "@/components/common/search-field";
import { TimezonePicker } from "@/components/common/timezone-picker";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { RadioGroup, RadioOption } from "@/components/ui/radio-group";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, Preview } from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";

function PasswordDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState("correct horse");
  return (
    <div className="w-64">
      <PasswordInput
        aria-label={t("password")}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </div>
  );
}

export const PASSWORD_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocPasswordInputPurpose",
  usage: "dsDocPasswordInputUsage",
  accessibility: "dsDocPasswordInputA11y",
  preview: (
    <Preview>
      <PasswordDemo />
    </Preview>
  ),
  props: [
    { name: "…Input props", type: "ComponentProps<Input>", description: "dsPropPasswordInputRest" },
  ],
  related: ["input", "icon-button"],
};

function PhoneDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState("600111222");
  return (
    <div className="w-64">
      <PhoneInput aria-label={t("designSystemSamplePhone")} value={value} onChange={setValue} />
    </div>
  );
}

export const PHONE_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocPhoneInputPurpose",
  usage: "dsDocPhoneInputUsage",
  accessibility: "dsDocPhoneInputA11y",
  preview: (
    <Preview>
      <PhoneDemo />
    </Preview>
  ),
  props: [
    {
      name: "value / onChange",
      type: "string",
      description: "dsPropPhoneInputValue",
      required: true,
    },
  ],
  related: ["input"],
};

function SearchDemo() {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  return (
    <div className="w-72">
      <SearchField label={t("designSystemSampleSearch")} value={query} onValueChange={setQuery} />
    </div>
  );
}

export const SEARCH_FIELD_DOC: ComponentDoc = {
  purpose: "dsDocSearchFieldPurpose",
  usage: "dsDocSearchFieldUsage",
  accessibility: "dsDocSearchFieldA11y",
  preview: (
    <Preview>
      <SearchDemo />
    </Preview>
  ),
  props: [
    { name: "label", type: "string", description: "dsPropSearchFieldLabel", required: true },
    {
      name: "value / onValueChange",
      type: "string",
      description: "dsPropSearchFieldValue",
      required: true,
    },
    {
      name: "placeholder",
      type: "string",
      default: "label",
      description: "dsPropSearchFieldPlaceholder",
    },
    { name: "autoFocus", type: "boolean", description: "dsPropSearchFieldAutofocus" },
  ],
  guidelines: [{ do: { text: "dsDocSearchFieldDo1" }, dont: { text: "dsDocSearchFieldDont1" } }],
  related: ["input", "shortcut-hint", "filter-menu"],
};

function DateTimeDemo() {
  const [value, setValue] = useState("2027-02-12T10:00");
  return (
    <div className="w-80">
      <DateTimeInput value={value} onChange={setValue} />
    </div>
  );
}

export const DATETIME_INPUT_DOC: ComponentDoc = {
  purpose: "dsDocDateTimeInputPurpose",
  usage: "dsDocDateTimeInputUsage",
  accessibility: "dsDocDateTimeInputA11y",
  preview: (
    <Preview>
      <DateTimeDemo />
    </Preview>
  ),
  props: [
    {
      name: "value / onChange",
      type: "string",
      description: "dsPropDateTimeInputValue",
      required: true,
    },
    {
      name: "type",
      type: '"date" | "datetime-local"',
      default: '"datetime-local"',
      description: "dsPropDateTimeInputType",
    },
    {
      name: "nullOption",
      type: "{ label, defaultValue? }",
      description: "dsPropDateTimeInputNull",
    },
    { name: "min / max", type: "string", description: "dsPropDateTimeInputRange" },
    {
      name: "size",
      type: '"default" | "lg"',
      default: '"default"',
      description: "dsPropDateTimeInputSize",
    },
    {
      name: "clearable / onClear",
      type: "boolean / () => void",
      description: "dsPropDateTimeInputClear",
    },
    { name: "suggestedDate", type: "string", description: "dsPropDateTimeInputSuggested" },
    { name: "disabled", type: "boolean", description: "dsPropDateTimeInputDisabled" },
  ],
  related: ["input", "timezone-picker"],
};

const OPTIONS = SAMPLE_PEOPLE.slice(0, 6).map((person) => ({
  value: person.id,
  label: person.name,
  description: person.role,
}));

function MultiSelectDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState<string[]>(["1", "3"]);
  return (
    <div className="w-72">
      <MultiSelect
        options={OPTIONS}
        value={value}
        onChange={setValue}
        aria-label={t("designSystemSamplePeople")}
        placeholder={t("designSystemSamplePeople")}
        searchPlaceholder={t("designSystemSampleSearch")}
        emptyText={t("noResultsLabel")}
      />
    </div>
  );
}

export const MULTI_SELECT_DOC: ComponentDoc = {
  purpose: "dsDocMultiSelectPurpose",
  usage: "dsDocMultiSelectUsage",
  accessibility: "dsDocMultiSelectA11y",
  preview: (
    <Preview>
      <MultiSelectDemo />
    </Preview>
  ),
  props: [
    {
      name: "options",
      type: "{ value, label, description? }[]",
      description: "dsPropMultiSelectOptions",
      required: true,
    },
    {
      name: "value / onChange",
      type: "string[]",
      description: "dsPropMultiSelectValue",
      required: true,
    },
    { name: "onCreateOption", type: "(name) => void", description: "dsPropMultiSelectCreate" },
    { name: "maxVisibleBadges", type: "number", description: "dsPropMultiSelectBadges" },
  ],
  guidelines: [{ do: { text: "dsDocMultiSelectDo1" }, dont: { text: "dsDocMultiSelectDont1" } }],
  related: ["select", "checkbox"],
};

export const LANGUAGE_SELECT_DOC: ComponentDoc = {
  purpose: "dsDocLanguageSelectPurpose",
  usage: "dsDocLanguageSelectUsage",
  accessibility: "dsDocLanguageSelectA11y",
  preview: (
    <Preview>
      <LanguageSelect />
    </Preview>
  ),
  props: [],
  related: ["select", "writing-language-menu"],
};

function TimezoneDemo() {
  const [value, setValue] = useState("Europe/Madrid");
  return (
    <div className="w-72">
      <TimezonePicker value={value} onChange={setValue} />
    </div>
  );
}

export const TIMEZONE_PICKER_DOC: ComponentDoc = {
  purpose: "dsDocTimezonePickerPurpose",
  usage: "dsDocTimezonePickerUsage",
  accessibility: "dsDocTimezonePickerA11y",
  preview: (
    <Preview>
      <TimezoneDemo />
    </Preview>
  ),
  props: [
    {
      name: "value / onChange",
      type: "string",
      description: "dsPropTimezonePickerValue",
      required: true,
    },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
  ],
  related: ["select", "datetime-input"],
};

function ChoiceDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState<"now" | "later">("now");
  return (
    <ChoiceGroup label={t("designSystemSampleChoice")} className="grid w-full max-w-md gap-2">
      <ChoiceCard
        icon={BellIcon}
        title={t("designSystemSampleChoiceNow")}
        body={t("designSystemSampleChoiceNowBody")}
        checked={value === "now"}
        onSelect={() => setValue("now")}
      />
      <ChoiceCard
        icon={CalendarIcon}
        title={t("designSystemSampleChoiceLater")}
        body={t("designSystemSampleChoiceLaterBody")}
        checked={value === "later"}
        onSelect={() => setValue("later")}
      />
    </ChoiceGroup>
  );
}

export const CHOICE_CARD_DOC: ComponentDoc = {
  purpose: "dsDocChoiceCardPurpose",
  usage: "dsDocChoiceCardUsage",
  accessibility: "dsDocChoiceCardA11y",
  preview: (
    <Preview>
      <ChoiceDemo />
    </Preview>
  ),
  props: [
    {
      name: "icon / title / body",
      type: "Icon / string / string",
      description: "dsPropChoiceCardContent",
      required: true,
    },
    { name: "checked", type: "boolean", description: "dsPropChoiceCardChecked" },
    { name: "onSelect", type: "() => void", description: "dsPropChoiceCardSelect", required: true },
    { name: "loading", type: "boolean", default: "false", description: "dsPropLoading" },
  ],
  related: ["select", "segmented-control"],
};

function RadioGroupDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState<"now" | "later">("now");
  return (
    <RadioGroup
      label={t("designSystemSampleChoice")}
      showLabel
      value={value}
      onValueChange={setValue}
      className="w-full max-w-md"
    >
      <RadioOption value="now" label={t("designSystemSampleChoiceNow")} />
      <RadioOption value="later" label={t("designSystemSampleChoiceLater")} />
    </RadioGroup>
  );
}

export const RADIO_GROUP_DOC: ComponentDoc = {
  purpose: "dsDocRadioGroupPurpose",
  usage: "dsDocRadioGroupUsage",
  accessibility: "dsDocRadioGroupA11y",
  preview: (
    <Preview>
      <RadioGroupDemo />
    </Preview>
  ),
  props: [
    { name: "label", type: "ReactNode", description: "dsPropRadioGroupLabel", required: true },
    {
      name: "value",
      type: "string | number | null",
      description: "dsPropRadioGroupValue",
      required: true,
    },
    {
      name: "onValueChange",
      type: "(value) => void",
      description: "dsPropRadioGroupChange",
      required: true,
    },
    {
      name: "variant",
      type: '"list" | "card"',
      default: '"list"',
      description: "dsPropRadioGroupVariant",
    },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
    {
      name: "layout",
      type: '"stack" | "inline" | "grid"',
      default: '"stack"',
      description: "dsPropRadioGroupLayout",
    },
    {
      name: "showLabel",
      type: "boolean",
      default: "false",
      description: "dsPropRadioGroupShowLabel",
    },
  ],
  related: ["choice-card", "segmented-control"],
};

function MarkdownDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState(
    "**hackOS** is the event platform.\n\n- Apply\n- Build\n- Present",
  );
  return (
    <div className="w-full max-w-xl">
      <MarkdownField
        id="ds-markdown"
        label={t("designSystemSampleDescription")}
        value={value}
        onChange={setValue}
      />
    </div>
  );
}

export const MARKDOWN_FIELD_DOC: ComponentDoc = {
  purpose: "dsDocMarkdownFieldPurpose",
  usage: "dsDocMarkdownFieldUsage",
  accessibility: "dsDocMarkdownFieldA11y",
  preview: (
    <Preview>
      <MarkdownDemo />
    </Preview>
  ),
  props: [
    { name: "id / label", type: "string", description: "dsPropMarkdownFieldLabel", required: true },
    {
      name: "value / onChange",
      type: "string",
      description: "dsPropMarkdownFieldValue",
      required: true,
    },
    { name: "action", type: "ReactNode", description: "dsPropMarkdownFieldAction" },
    { name: "bare", type: "boolean", default: "false", description: "dsPropMarkdownFieldBare" },
  ],
  related: ["textarea", "markdown", "writing-language-menu"],
};

function FormRowsDemo() {
  const { t } = useLocale();
  const [on, setOn] = useState(true);
  return (
    <div className="w-full max-w-xl">
      <FormRowsVariant value="settings">
        <RowGroup title={t("designSystemSampleProperties")}>
          <FieldRow id="rows-name" label={t("name")} error={undefined}>
            <Input id="rows-name" defaultValue="Ada Lovelace" className="w-full" />
          </FieldRow>
          <SwitchRow
            id="rows-switch"
            icon={BellIcon}
            label={t("designSystemSampleSwitch")}
            checked={on}
            onCheckedChange={setOn}
          />
          <SummaryRow
            id="rows-summary"
            icon={CalendarIcon}
            label={t("designSystemSampleJoined")}
            value="12 Feb 2027"
            onOpen={() => {}}
          />
          <Row icon={BellIcon} error={t("designSystemSampleError")}>
            <ChoiceRow type="checkbox" label={t("designSystemSampleCheckbox")} defaultChecked />
          </Row>
        </RowGroup>
      </FormRowsVariant>
      <FieldError>{t("designSystemSampleError")}</FieldError>
    </div>
  );
}

export const FORM_ROWS_DOC: ComponentDoc = {
  purpose: "dsDocFormRowsPurpose",
  usage: "dsDocFormRowsUsage",
  accessibility: "dsDocFormRowsA11y",
  preview: (
    <Preview>
      <FormRowsDemo />
    </Preview>
  ),
  props: [
    {
      name: "FormRowsVariant value",
      type: '"settings" | …',
      description: "dsPropFormRowsVariant",
      required: true,
    },
    {
      name: "FieldRow id / label",
      type: "string",
      description: "dsPropFormRowsField",
      required: true,
    },
    { name: "hint", type: "string", description: "dsPropFormRowsHint" },
    { name: "error", type: "string", description: "dsPropFormRowsError" },
    { name: "SummaryRow onOpen", type: "() => void", description: "dsPropFormRowsOpen" },
  ],
  guidelines: [{ do: { text: "dsDocFormRowsDo1" }, dont: { text: "dsDocFormRowsDont1" } }],
  related: ["input", "switch", "form"],
};

function FormDemo() {
  const { t } = useLocale();
  const form = useForm<{ email: string }>({ defaultValues: { email: "" } });
  return (
    <Form {...form}>
      <form className="w-72 space-y-3" onSubmit={form.handleSubmit(() => {})}>
        <FormField
          control={form.control}
          name="email"
          rules={{ required: t("designSystemSampleError") }}
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("email")}</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit">{t("designSystemSampleSave")}</Button>
      </form>
    </Form>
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
  props: [
    {
      name: "Form …useForm()",
      type: "UseFormReturn",
      description: "dsPropFormForm",
      required: true,
    },
    {
      name: "FormField name / control / rules",
      type: "react-hook-form",
      description: "dsPropFormField",
      required: true,
    },
    { name: "FormMessage", type: "component", description: "dsPropFormMessage" },
  ],
  related: ["form-rows", "input", "submit-button"],
};
