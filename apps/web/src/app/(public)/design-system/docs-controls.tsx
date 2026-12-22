"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useId, useState } from "react";
import { InfoHint } from "@/components/common/info-hint";
import { PermissionStateControl } from "@/components/common/permission-state-control";
import { PlainButton } from "@/components/common/plain-button";
import { ScaleButtons } from "@/components/common/scale-buttons";
import { ShortcutKbd, ShortcutTooltip } from "@/components/common/shortcut-hint";
import { SubmitButton } from "@/components/common/submit-button";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { languageLabel, WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { LANGS } from "@/lib/locale";
import { SHORTCUTS, type ShortcutId } from "@/lib/shortcuts";
import { toast } from "@/lib/toast";
import type { Language, PermissionState } from "@/lib/types";
import { cn } from "@/lib/utils";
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
import { useDemoRequest } from "./use-demo-request";

function ExpandingRow() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const details = useId();
  return (
    <div className="w-full max-w-sm">
      <PlainButton
        aria-expanded={open}
        aria-controls={details}
        onClick={() => setOpen(!open)}
        className="flex min-h-control w-full items-center justify-between gap-3 rounded-control px-2 py-1.5 text-left hover:bg-muted"
      >
        <span>{"Open Campus"}</span>
        <CaretDownIcon aria-hidden="true" className={cn("size-4", open && "rotate-180")} />
      </PlainButton>
      <p id={details} hidden={!open} className="px-2 py-1.5 text-sm text-muted-foreground">
        {t("surfaceProjectSummary")}
      </p>
    </div>
  );
}

export const PLAIN_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocPlainButtonPurpose",
  usage: "dsDocPlainButtonUsage",
  accessibility: "dsDocPlainButtonA11y",
  preview: (
    <Preview>
      <ExpandingRow />
    </Preview>
  ),
  props: [
    prop("type", '"button" | "submit" | "reset"', "dsPropPlainButtonType", '"button"'),
    prop("onClick", "(event: MouseEvent) => void", "dsPropButtonOnClick"),
    booleanProp("disabled", "dsPropPlainButtonDisabled"),
    prop("className", "string", "dsPropPlainButtonClassname"),
  ],
  guidelines: [
    {
      do: { text: "dsDocPlainButtonDo1", demo: <ExpandingRow /> },
      dont: { text: "dsDocPlainButtonDont1", demo: <BoxedPlainButton /> },
    },
  ],
  related: ["button", "icon-button", "disclosure"],
};

function BoxedPlainButton() {
  const { t } = useLocale();
  return (
    <PlainButton className="rounded-control border px-3 py-2">
      {t("designSystemSampleInvitePeople")}
    </PlainButton>
  );
}

function SubmitDemo() {
  const { t } = useLocale();
  const [pending, send] = useDemoRequest();
  const id = useId();
  return (
    <Preview>
      <form
        className="w-full max-w-sm space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          send(() => toast.success(t("surfacePreviewSaved")));
        }}
      >
        <div className="space-y-2">
          <Label htmlFor={id}>{t("surfacePreviewName")}</Label>
          <Input id={id} defaultValue="Open Campus" />
        </div>
        <SubmitButton pending={pending}>{t("saveChanges")}</SubmitButton>
      </form>
    </Preview>
  );
}

function SubmitSample({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <SubmitButton pending={values.pending === true} disabled={values.disabled === true}>
      {t("saveChanges")}
    </SubmitButton>
  );
}

function SubmitWait({ twice }: { twice?: boolean }) {
  const { t } = useLocale();
  return (
    <>
      {twice && (
        <span className="type-meta inline-flex items-center gap-2">
          <Spinner className="size-3.5" />
          {t("saveStateSaving")}
        </span>
      )}
      <SubmitButton pending>{t("saveChanges")}</SubmitButton>
    </>
  );
}

export const SUBMIT_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocSubmitButtonPurpose",
  usage: "dsDocSubmitButtonUsage",
  accessibility: "dsDocSubmitButtonA11y",
  playground: (values) => <SubmitSample values={values} />,
  preview: <SubmitDemo />,
  props: [
    booleanProp("pending", "dsPropSubmitButtonPending"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("type", '"submit" | "button" | "reset"', "dsPropButtonType", '"submit"'),
    prop("…", "ComponentProps<typeof Button>", "dsPropSubmitButtonVariant"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSubmitButtonDo1", demo: <SubmitWait /> },
      dont: { text: "dsDocSubmitButtonDont1", demo: <SubmitWait twice /> },
    },
  ],
  related: ["button", "form", "save-status"],
};

function ThemeSwitch() {
  const { t } = useLocale();
  const id = useId();
  const [dark, setDark] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Switch id={id} checked={dark} onCheckedChange={setDark} />
      <Label htmlFor={id}>{t("dark")}</Label>
    </div>
  );
}

export const THEME_TOGGLE_DOC: ComponentDoc = {
  purpose: "dsDocThemeTogglePurpose",
  usage: "dsDocThemeToggleUsage",
  accessibility: "dsDocThemeToggleA11y",
  preview: (
    <Preview>
      <ThemeToggle />
    </Preview>
  ),
  props: [],
  guidelines: [
    {
      do: { text: "dsDocThemeToggleDo1", demo: <ThemeToggle /> },
      dont: { text: "dsDocThemeToggleDont1", demo: <ThemeSwitch /> },
    },
  ],
  related: ["icon-button", "dropdown-menu", "language-select"],
};

function ScaleDemo({
  max = 5,
  question,
  ...props
}: Omit<Parameters<typeof ScaleButtons>[0], "value" | "onChange"> & { question?: MessageKey }) {
  const { t } = useLocale();
  const id = useId();
  const [value, setValue] = useState<number | null>(3);
  return (
    <div className="min-w-0 space-y-2">
      {question && (
        <p id={id} className="type-label">
          {t(question)}
        </p>
      )}
      <ScaleButtons
        {...props}
        max={max}
        value={value}
        onChange={setValue}
        aria-labelledby={question && id}
        className="flex-wrap overflow-visible"
      />
    </div>
  );
}

export const SCALE_BUTTONS_DOC: ComponentDoc = {
  purpose: "dsDocScaleButtonsPurpose",
  usage: "dsDocScaleButtonsUsage",
  accessibility: "dsDocScaleButtonsA11y",
  playground: (values) => (
    <ScaleDemo
      question="judgingDemoCriterionInnovation"
      min={Number(values.min)}
      max={Number(values.max)}
      clearSize={values.clearSize as "xs" | "default"}
      disabled={values.disabled === true}
    />
  ),
  preview: (
    <Preview>
      <ScaleDemo question="judgingDemoCriterionInnovation" />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-4">
      <MatrixRow label="0 – 10">
        <ScaleDemo max={10} question="judgingDemoCriterionInnovation" />
      </MatrixRow>
      <MatrixRow label='clearSize="xs"'>
        <ScaleDemo clearSize="xs" question="judgingDemoCriterionInnovation" />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label="disabled">
        <ScaleDemo disabled question="judgingDemoCriterionInnovation" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("value", "number | null", "dsPropScaleButtonsValue"),
    requiredProp("onChange", "(value: number | null) => void", "dsPropScaleButtonsChange"),
    {
      name: "min",
      type: "number",
      values: ["0", "1"],
      default: "0",
      description: "dsPropScaleButtonsMin",
    },
    {
      name: "max",
      type: "number",
      values: ["5", "10"],
      default: "10",
      description: "dsPropScaleButtonsMax",
    },
    {
      name: "clearSize",
      type: '"default" | "xs"',
      values: ["default", "xs"],
      default: '"default"',
      description: "dsPropScaleButtonsClear",
    },
    booleanProp("disabled", "dsPropDisabled"),
    prop("aria-labelledby", "string", "dsPropScaleButtonsLabelledby"),
    prop("aria-describedby", "string", "dsPropScaleButtonsDescribedby"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocScaleButtonsDo1",
        demo: <ScaleDemo max={3} question="judgingDemoCriterionInnovation" />,
      },
      dont: { text: "dsDocScaleButtonsDont1", demo: <ScaleDemo max={3} /> },
    },
  ],
  related: ["segmented-control", "radio-group"],
};

function HintedLabel({ repeats }: { repeats?: boolean }) {
  const { t } = useLocale();
  const label = t(repeats ? "email" : "colVisibility");
  return (
    <span className="inline-flex items-center gap-1">
      <span className="type-label">{label}</span>
      <InfoHint label={label}>{repeats ? label : t("designSystemSampleInfoBody")}</InfoHint>
    </span>
  );
}

export const INFO_HINT_DOC: ComponentDoc = {
  purpose: "dsDocInfoHintPurpose",
  usage: "dsDocInfoHintUsage",
  accessibility: "dsDocInfoHintA11y",
  preview: (
    <Preview>
      <HintedLabel />
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropInfoHintLabel"),
    requiredProp("children", "ReactNode", "dsPropInfoHintChildren"),
  ],
  guidelines: [
    {
      do: { text: "dsDocInfoHintDo1", demo: <HintedLabel /> },
      dont: { text: "dsDocInfoHintDont1", demo: <HintedLabel repeats /> },
    },
  ],
  related: ["tooltip", "popover", "label"],
};

const SHORTCUT_IDS = Object.keys(SHORTCUTS) as ShortcutId[];

function SaveWithShortcut({ typed }: { typed?: boolean }) {
  const { t } = useLocale();
  if (typed) return <Button variant="outline">{`${t("save")} (⌘S)`}</Button>;
  return (
    <ShortcutTooltip shortcut="save">
      <Button variant="outline">{t("save")}</Button>
    </ShortcutTooltip>
  );
}

function ShortcutNames() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-3">
      {SHORTCUT_IDS.map((shortcut) => (
        <MatrixRow key={shortcut} label={shortcut}>
          <ShortcutKbd shortcut={shortcut} />
          <span className="text-sm">{t(SHORTCUTS[shortcut].label)}</span>
        </MatrixRow>
      ))}
    </Preview>
  );
}

export const SHORTCUT_HINT_DOC: ComponentDoc = {
  purpose: "dsDocShortcutPurpose",
  usage: "dsDocShortcutUsage",
  accessibility: "dsDocShortcutA11y",
  preview: (
    <Preview>
      <SaveWithShortcut />
    </Preview>
  ),
  variants: <ShortcutNames />,
  props: [
    requiredProp(
      "shortcut",
      SHORTCUT_IDS.map((id) => `"${id}"`).join(" | "),
      "dsPropShortcutShortcut",
    ),
    prop("className", "string", "dsPropClassName"),
    requiredProp("ShortcutTooltip shortcut", "ShortcutId", "dsPropShortcutShortcut"),
    requiredProp("ShortcutTooltip children", "ReactElement", "dsPropShortcutChildren"),
    prop("ShortcutTooltip label", "string", "dsPropShortcutLabel"),
    prop(
      "ShortcutTooltip side",
      '"top" | "right" | "bottom" | "left"',
      "dsPropShortcutSide",
      '"top"',
    ),
    booleanProp("ShortcutTooltip hidden", "dsPropShortcutHidden"),
  ],
  guidelines: [
    {
      do: { text: "dsDocShortcutDo1", demo: <SaveWithShortcut /> },
      dont: { text: "dsDocShortcutDont1", demo: <SaveWithShortcut typed /> },
    },
  ],
  related: ["tooltip", "search-field"],
};

function PermissionDemo({
  label = "capabilityDescriptionProjectsEdit",
  ...props
}: {
  label?: MessageKey;
  disabled?: boolean;
  hints?: boolean;
}) {
  const { t } = useLocale();
  const [state, setState] = useState<PermissionState>("inherit");
  return (
    <div className="flex w-full max-w-md items-center justify-between gap-3">
      <span className="type-label">{t(label)}</span>
      <PermissionStateControl
        label={t(label)}
        state={state}
        onChange={setState}
        disabled={props.disabled}
        hints={props.hints ? { inherit: t("capabilityInheritRule") } : undefined}
      />
    </div>
  );
}

const PERMISSION_STATES = [
  "deny",
  "inherit",
  "allow",
] as const satisfies readonly PermissionState[];

export const PERMISSION_STATE_DOC: ComponentDoc = {
  purpose: "dsDocPermissionPurpose",
  usage: "dsDocPermissionUsage",
  accessibility: "dsDocPermissionA11y",
  preview: (
    <Preview>
      <PermissionDemo hints />
    </Preview>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label="disabled">
        <PermissionDemo disabled />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropPermissionLabel"),
    requiredProp("state", union(PERMISSION_STATES), "dsPropPermissionState"),
    requiredProp("onChange", "(state: PermissionState) => void", "dsPropOnChange"),
    prop("hints", "Partial<Record<PermissionState, string>>", "dsPropPermissionHints"),
    booleanProp("disabled", "dsPropDisabled"),
  ],
  guidelines: [
    {
      do: { text: "dsDocPermissionDo1", demo: <PermissionDemo hints /> },
      dont: {
        text: "dsDocPermissionDont1",
        demo: <PermissionDemo label="designSystemSampleSwitch" />,
      },
    },
  ],
  related: ["segmented-control", "switch"],
};

const TAGLINES: Record<Language, string> = {
  es: "Crea en equipo en A Coruña",
  gl: "Crea en equipo na Coruña",
  en: "Build together in A Coruña",
};

function WritingLanguageDemo({ size, disabled }: { size?: "xs"; disabled?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  const [writing, setWriting] = useState<Language>("es");
  const [texts, setTexts] = useState<Record<Language, string>>({ ...TAGLINES, gl: "" });
  const [modified, setModified] = useState(true);
  return (
    <div className="w-full max-w-md space-y-2">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{t("designSystemSampleDescription")}</Label>
        <WritingLanguageMenu
          writing={writing}
          onWriting={setWriting}
          filled={new Set(LANGS.filter((language) => texts[language].trim() !== ""))}
          modified={modified}
          size={size}
          disabled={disabled}
          onTranslate={() => {
            setTexts({ ...TAGLINES, [writing]: texts[writing] });
            setModified(false);
          }}
        />
      </div>
      <Textarea
        id={id}
        lang={writing}
        rows={2}
        disabled={disabled}
        value={texts[writing]}
        onChange={(event) => {
          setTexts({ ...texts, [writing]: event.target.value });
          setModified(true);
        }}
      />
    </div>
  );
}

function FieldPerLanguage() {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="w-full space-y-3">
      {LANGS.map((language) => (
        <div key={language} className="space-y-1">
          <Label htmlFor={`${id}-${language}`}>{languageLabel(language, t)}</Label>
          <Input id={`${id}-${language}`} lang={language} defaultValue={TAGLINES[language]} />
        </div>
      ))}
    </div>
  );
}

export const WRITING_LANGUAGE_DOC: ComponentDoc = {
  purpose: "dsDocWritingLanguagePurpose",
  usage: "dsDocWritingLanguageUsage",
  accessibility: "dsDocWritingLanguageA11y",
  preview: (
    <Preview>
      <WritingLanguageDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label='size="xs"'>
        <WritingLanguageDemo size="xs" />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label="disabled">
        <WritingLanguageDemo disabled />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("writing", union(LANGS), "dsPropWritingLanguageWriting"),
    requiredProp("onWriting", "(language: Language) => void", "dsPropOnChange"),
    requiredProp("filled", "ReadonlySet<Language>", "dsPropWritingLanguageFilled"),
    prop("onTranslate", "() => void", "dsPropWritingLanguageTranslate"),
    booleanProp("modified", "dsPropWritingLanguageModified"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("size", '"xs"', "dsPropWritingLanguageSize"),
  ],
  guidelines: [
    {
      do: { text: "dsDocWritingLanguageDo1", demo: <WritingLanguageDemo /> },
      dont: { text: "dsDocWritingLanguageDont1", demo: <FieldPerLanguage /> },
    },
  ],
  related: ["multilingual-input", "markdown-field", "language-select"],
};
