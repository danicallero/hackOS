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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  accessibility: "dsDocInputA11y",
  preview: (
    <Preview>
      <InputStates />
    </Preview>
  ),
  variants: <InputSizes />,
  states: <InputStates />,
  props: [
    { name: "size", type: union(INPUT_SIZES), default: '"default"' },
    { name: "aria-invalid", type: "boolean" },
    { name: "disabled", type: "boolean", default: "false" },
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
  accessibility: "dsDocLocalizedA11y",
  preview: (
    <Preview>
      <LocalizedDemo />
    </Preview>
  ),
  props: [
    { name: "value / onChange", type: "Record<es | gl | en, string>" },
    { name: "multiline", type: "boolean", default: "false" },
    { name: "initialLanguage", type: "es | gl | en", default: "es" },
    { name: "invalid / disabled", type: "boolean" },
  ],
  guidelines: [{ do: { text: "dsDocLocalizedDo1" }, dont: { text: "dsDocLocalizedDont1" } }],
};

export const TEXTAREA_DOC: ComponentDoc = {
  purpose: "dsDocTextareaPurpose",
  accessibility: "dsDocInputA11y",
  preview: (
    <Preview>
      <TextareaStates />
    </Preview>
  ),
  states: <TextareaStates />,
  props: [
    { name: "rows", type: "number" },
    { name: "aria-invalid", type: "boolean" },
    { name: "disabled", type: "boolean", default: "false" },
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
  accessibility: "dsDocSelectA11y",
  preview: (
    <Preview>
      <SelectStates />
    </Preview>
  ),
  states: <SelectStates />,
  props: [
    { name: "value / defaultValue", type: "string" },
    { name: "onValueChange", type: "(value: string) => void" },
    { name: "SelectTrigger size", type: '"default" | "lg"', default: '"default"' },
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
  accessibility: "dsDocCheckboxA11y",
  preview: (
    <Preview>
      <CheckboxStates />
    </Preview>
  ),
  states: <CheckboxStates />,
  props: [
    { name: "checked / defaultChecked", type: 'boolean | "indeterminate"' },
    { name: "onCheckedChange", type: "(checked) => void" },
    { name: "aria-invalid", type: "boolean" },
    { name: "disabled", type: "boolean", default: "false" },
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
  accessibility: "dsDocSwitchA11y",
  preview: (
    <Preview>
      <SwitchStates />
    </Preview>
  ),
  states: <SwitchStates />,
  props: [
    { name: "checked / defaultChecked", type: "boolean" },
    { name: "onCheckedChange", type: "(checked: boolean) => void" },
    { name: "disabled", type: "boolean", default: "false" },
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
  accessibility: "dsDocUnderlineNavA11y",
  preview: (
    <Preview className="block">
      <UnderlineNavDemo />
    </Preview>
  ),
  props: [
    { name: "label", type: "string (required)" },
    { name: "items", type: "UnderlineNavLink[] | UnderlineNavTab[]" },
    { name: "value / onValueChange", type: "in-page tabs only" },
    { name: "item.count", type: "number" },
    { name: "item.unsaved", type: "boolean" },
  ],
  guidelines: [{ do: { text: "dsDocUnderlineNavDo1" }, dont: { text: "dsDocUnderlineNavDont1" } }],
};

function TabsDemo() {
  const { t } = useLocale();
  return (
    <Tabs defaultValue="one">
      <TabsList>
        <TabsTrigger value="one">{t("designSystemViewIndex")}</TabsTrigger>
        <TabsTrigger value="two">{t("designSystemViewRecord")}</TabsTrigger>
      </TabsList>
      <TabsContent value="one" className="pt-3 text-sm">
        {t("designSystemViewIndex")}
      </TabsContent>
      <TabsContent value="two" className="pt-3 text-sm">
        {t("designSystemViewRecord")}
      </TabsContent>
    </Tabs>
  );
}

export const TABS_DOC: ComponentDoc = {
  purpose: "dsDocTabsPurpose",
  accessibility: "dsDocTabsA11y",
  preview: (
    <Preview className="block">
      <TabsDemo />
    </Preview>
  ),
  props: [
    { name: "value / defaultValue", type: "string" },
    { name: "TabsTrigger value", type: "string (required)" },
    { name: "TabsContent value", type: "string (required)" },
  ],
  guidelines: [{ do: { text: "dsDocTabsDo1" }, dont: { text: "dsDocTabsDont1" } }],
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
  accessibility: "dsDocSegmentedControlA11y",
  preview: (
    <Preview className="block">
      <SegmentedDemo />
    </Preview>
  ),
  props: [
    { name: "label", type: "string (required)" },
    { name: "value / onValueChange", type: "string (required)" },
    { name: "items", type: "{ value, label }[] (2–4)" },
  ],
  guidelines: [
    { do: { text: "dsDocSegmentedControlDo1" }, dont: { text: "dsDocSegmentedControlDont1" } },
  ],
};
