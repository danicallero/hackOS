"use client";

import { useId, useState } from "react";
import { LocalizedField, type LocalizedValue } from "@/components/common/localized-field";
import { SegmentedControl } from "@/components/common/segmented-control";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, MatrixRow, Preview } from "./doc-kit";
import { INPUT_SIZES, union } from "./doc-props";

type FieldState = "default" | "invalid" | "disabled";
const FIELD_STATES: readonly FieldState[] = ["default", "invalid", "disabled"];

const stateProps = (state: FieldState) => ({
  "aria-invalid": state === "invalid" || undefined,
  disabled: state === "disabled",
});

function Field({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children(id)}
    </div>
  );
}

function InputStates() {
  const { t } = useLocale();
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {FIELD_STATES.map((state) => (
        <Field key={state} label={`${t("name")} · ${state}`}>
          {(id) => <Input id={id} defaultValue="Ada Lovelace" {...stateProps(state)} />}
        </Field>
      ))}
    </div>
  );
}

function InputSizes() {
  return (
    <>
      {INPUT_SIZES.map((size) => (
        <MatrixRow key={size} label={size}>
          <Input size={size} aria-label={size} defaultValue="Ada Lovelace" className="max-w-xs" />
        </MatrixRow>
      ))}
    </>
  );
}

function FieldGuideline({ labelled }: { labelled: boolean }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="w-full space-y-2">
      {labelled && <Label htmlFor={id}>{t("email")}</Label>}
      <Input id={id} type="email" placeholder={t("emailPlaceholder")} aria-label={t("email")} />
    </div>
  );
}

export const INPUT_DOC: ComponentDoc = {
  purpose: "dsDocInputPurpose",
  usage: "dsDocInputUsage",
  variantNotes: [
    { label: "default", text: "dsVariantInputDefault" },
    { label: "lg", text: "dsVariantInputLg" },
  ],
  related: ["textarea", "select", "localized-field", "password-input"],
  accessibility: "dsDocInputA11y",
  preview: (
    <Preview>
      <InputStates />
    </Preview>
  ),
  variants: <InputSizes />,
  states: <InputStates />,
  props: [
    {
      name: "size",
      type: union(INPUT_SIZES),
      default: '"default"',
      description: "dsPropInputSize",
    },
    { name: "aria-invalid", type: "boolean", description: "dsPropInvalid" },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
  ],
  guidelines: [
    {
      do: { text: "dsDocInputDo1", demo: <FieldGuideline labelled /> },
      dont: { text: "dsDocInputDont1", demo: <FieldGuideline labelled={false} /> },
    },
  ],
};

function TextareaStates() {
  const { t } = useLocale();
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {FIELD_STATES.map((state) => (
        <Field key={state} label={`${t("notesLabel")} · ${state}`}>
          {(id) => <Textarea id={id} {...stateProps(state)} />}
        </Field>
      ))}
    </div>
  );
}

function LocalizedDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState<LocalizedValue>({
    es: "Bienvenida",
    gl: "",
    en: "Welcome",
  });
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field label={t("name")}>
        {(id) => <LocalizedField id={id} value={value} onChange={setValue} />}
      </Field>
      <Field label={t("notesLabel")}>
        {(id) => <LocalizedField id={id} value={value} onChange={setValue} multiline />}
      </Field>
    </div>
  );
}

export const LOCALIZED_FIELD_DOC: ComponentDoc = {
  purpose: "dsDocLocalizedPurpose",
  usage: "dsDocLocalizedUsage",
  related: ["input", "textarea", "writing-language-menu"],
  accessibility: "dsDocLocalizedA11y",
  preview: (
    <Preview>
      <LocalizedDemo />
    </Preview>
  ),
  props: [
    {
      name: "value / onChange",
      type: "Record<es | gl | en, string>",
      description: "dsPropLocalizedFieldValueOnchange",
    },
    {
      name: "multiline",
      type: "boolean",
      default: "false",
      description: "dsPropLocalizedFieldMultiline",
    },
    {
      name: "initialLanguage",
      type: "es | gl | en",
      default: "es",
      description: "dsPropLocalizedFieldInitiallanguage",
    },
    {
      name: "invalid / disabled",
      type: "boolean",
      description: "dsPropLocalizedFieldInvalidDisabled",
    },
  ],
  guidelines: [{ do: { text: "dsDocLocalizedDo1" }, dont: { text: "dsDocLocalizedDont1" } }],
};

export const TEXTAREA_DOC: ComponentDoc = {
  purpose: "dsDocTextareaPurpose",
  usage: "dsDocTextareaUsage",
  related: ["input", "markdown-field", "localized-field"],
  accessibility: "dsDocInputA11y",
  preview: (
    <Preview>
      <TextareaStates />
    </Preview>
  ),
  states: <TextareaStates />,
  props: [
    { name: "rows", type: "number", description: "dsPropTextareaRows" },
    { name: "aria-invalid", type: "boolean", description: "dsPropInvalid" },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
  ],
};

function SelectStates() {
  const { t } = useLocale();
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {FIELD_STATES.map((state) => (
        <Field key={state} label={`${t("colRole")} · ${state}`}>
          {(id) => (
            <Select defaultValue="participant" disabled={state === "disabled"}>
              <SelectTrigger
                id={id}
                className="w-full"
                aria-invalid={state === "invalid" || undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="participant">Participant</SelectItem>
                <SelectItem value="mentor">Mentor</SelectItem>
                <SelectItem value="judge">Judge</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      ))}
    </div>
  );
}

export const SELECT_DOC: ComponentDoc = {
  purpose: "dsDocSelectPurpose",
  usage: "dsDocSelectUsage",
  related: ["segmented-control", "multi-select", "checkbox"],
  accessibility: "dsDocSelectA11y",
  preview: (
    <Preview>
      <SelectStates />
    </Preview>
  ),
  states: <SelectStates />,
  props: [
    { name: "value / defaultValue", type: "string", description: "dsPropSelectValueDefaultvalue" },
    {
      name: "onValueChange",
      type: "(value: string) => void",
      description: "dsPropSelectOnvaluechange",
    },
    {
      name: "SelectTrigger size",
      type: '"default" | "lg"',
      default: '"default"',
      description: "dsPropSelectSelecttriggerSize",
    },
  ],
  guidelines: [{ do: { text: "dsDocSelectDo1" }, dont: { text: "dsDocSelectDont1" } }],
};

function CheckboxStates() {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-6">
      {FIELD_STATES.map((state) => (
        <div key={state} className="flex items-center gap-2">
          <Checkbox id={`${id}-${state}`} defaultChecked {...stateProps(state)} />
          <Label htmlFor={`${id}-${state}`} className="font-normal">
            {t("designSystemSampleCheckbox")} · {state}
          </Label>
        </div>
      ))}
    </div>
  );
}

export const CHECKBOX_DOC: ComponentDoc = {
  purpose: "dsDocCheckboxPurpose",
  usage: "dsDocCheckboxUsage",
  related: ["switch", "select"],
  accessibility: "dsDocCheckboxA11y",
  preview: (
    <Preview>
      <CheckboxStates />
    </Preview>
  ),
  states: <CheckboxStates />,
  props: [
    {
      name: "checked / defaultChecked",
      type: 'boolean | "indeterminate"',
      description: "dsPropCheckboxCheckedDefaultchecked",
    },
    {
      name: "onCheckedChange",
      type: "(checked) => void",
      description: "dsPropCheckboxOncheckedchange",
    },
    { name: "aria-invalid", type: "boolean", description: "dsPropInvalid" },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
  ],
};

function SwitchStates() {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-6">
      {FIELD_STATES.filter((state) => state !== "invalid").map((state) => (
        <div key={state} className="flex items-center gap-2">
          <Switch id={`${id}-${state}`} defaultChecked disabled={state === "disabled"} />
          <Label htmlFor={`${id}-${state}`} className="font-normal">
            {t("designSystemSampleSwitch")} · {state}
          </Label>
        </div>
      ))}
    </div>
  );
}

export const SWITCH_DOC: ComponentDoc = {
  purpose: "dsDocSwitchPurpose",
  usage: "dsDocSwitchUsage",
  related: ["checkbox"],
  accessibility: "dsDocSwitchA11y",
  preview: (
    <Preview>
      <SwitchStates />
    </Preview>
  ),
  states: <SwitchStates />,
  props: [
    {
      name: "checked / defaultChecked",
      type: "boolean",
      description: "dsPropSwitchCheckedDefaultchecked",
    },
    {
      name: "onCheckedChange",
      type: "(checked: boolean) => void",
      description: "dsPropSwitchOncheckedchange",
    },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
  ],
  guidelines: [{ do: { text: "dsDocSwitchDo1" }, dont: { text: "dsDocSwitchDont1" } }],
};

function UnderlineNavDemo() {
  const { t } = useLocale();
  const [view, setView] = useState("one");
  return (
    <Tabs value={view} onValueChange={setView}>
      <UnderlineNav
        label={t("designSystemTitle")}
        value={view}
        onValueChange={setView}
        items={[
          { value: "one", label: t("designSystemViewIndex"), count: 12 },
          { value: "two", label: t("designSystemViewRecord") },
          { value: "three", label: t("designSystemViewInbox") },
        ]}
      />
      {["one", "two", "three"].map((value) => (
        <TabsContent key={value} value={value} className="pt-3 text-sm">
          {value}
        </TabsContent>
      ))}
    </Tabs>
  );
}

export const UNDERLINE_NAV_DOC: ComponentDoc = {
  purpose: "dsDocUnderlineNavPurpose",
  usage: "dsDocUnderlineNavUsage",
  related: ["segmented-control", "count-chip"],
  accessibility: "dsDocUnderlineNavA11y",
  preview: (
    <Preview className="block">
      <UnderlineNavDemo />
    </Preview>
  ),
  props: [
    {
      name: "label",
      type: "string (required)",
      description: "dsPropUnderlineNavLabel",
      required: true,
    },
    {
      name: "items",
      type: "UnderlineNavLink[] | UnderlineNavTab[]",
      description: "dsPropUnderlineNavItems",
    },
    {
      name: "value / onValueChange",
      type: "in-page tabs only",
      description: "dsPropUnderlineNavValueOnvaluechange",
    },
    { name: "item.count", type: "number", description: "dsPropUnderlineNavItemCount" },
    { name: "item.unsaved", type: "boolean", description: "dsPropUnderlineNavItemUnsaved" },
  ],
  guidelines: [{ do: { text: "dsDocUnderlineNavDo1" }, dont: { text: "dsDocUnderlineNavDont1" } }],
};

function SegmentedDemo() {
  const { t } = useLocale();
  const [value, setValue] = useState("list");
  return (
    <SegmentedControl
      label={t("scheduleView")}
      value={value}
      onValueChange={setValue}
      items={[
        { value: "list", label: t("scheduleList") },
        { value: "calendar", label: t("scheduleCalendar") },
      ]}
    />
  );
}

export const SEGMENTED_DOC: ComponentDoc = {
  purpose: "dsDocSegmentedControlPurpose",
  usage: "dsDocSegmentedControlUsage",
  related: ["underline-nav", "select"],
  accessibility: "dsDocSegmentedControlA11y",
  preview: (
    <Preview className="block">
      <SegmentedDemo />
    </Preview>
  ),
  props: [
    {
      name: "label",
      type: "string (required)",
      description: "dsPropSegmentedLabel",
      required: true,
    },
    {
      name: "value / onValueChange",
      type: "string (required)",
      description: "dsPropSegmentedValueOnvaluechange",
      required: true,
    },
    { name: "items", type: "{ value, label }[] (2–4)", description: "dsPropSegmentedItems" },
  ],
  guidelines: [
    { do: { text: "dsDocSegmentedControlDo1" }, dont: { text: "dsDocSegmentedControlDont1" } },
  ],
};
