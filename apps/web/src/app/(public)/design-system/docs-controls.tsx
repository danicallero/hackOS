"use client";

import { useState } from "react";
import { InfoHint } from "@/components/common/info-hint";
import { PermissionStateControl } from "@/components/common/permission-state-control";
import { PlainButton } from "@/components/common/plain-button";
import { ScaleButtons } from "@/components/common/scale-buttons";
import { ShortcutKbd, ShortcutTooltip } from "@/components/common/shortcut-hint";
import { SubmitButton } from "@/components/common/submit-button";
import { ThemeToggle } from "@/components/common/theme-toggle";
import { WritingLanguageMenu } from "@/components/common/writing-language-menu";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import type { Language, PermissionState } from "@/lib/types";
import { type ComponentDoc, Preview } from "./doc-kit";

function PlainButtonDemo({ asButton }: { asButton?: boolean }) {
  const { t } = useLocale();
  return asButton ? (
    <PlainButton className="rounded-control border px-3 py-2">
      {t("designSystemSampleInvite")}
    </PlainButton>
  ) : (
    <PlainButton className="flex w-64 items-center justify-between rounded-control px-2 py-1.5 text-left hover:bg-muted">
      <span>{"Ada Lovelace"}</span>
      <span className="text-muted-foreground">{t("designSystemSampleEdit")}</span>
    </PlainButton>
  );
}

export const PLAIN_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocPlainButtonPurpose",
  usage: "dsDocPlainButtonUsage",
  accessibility: "dsDocPlainButtonA11y",
  preview: (
    <Preview>
      <PlainButtonDemo />
    </Preview>
  ),
  props: [
    {
      name: "type",
      type: '"button" | "submit"',
      default: '"button"',
      description: "dsPropPlainButtonType",
    },
    { name: "className", type: "string", description: "dsPropPlainButtonClassname" },
  ],
  guidelines: [
    {
      do: { text: "dsDocPlainButtonDo1", demo: <PlainButtonDemo /> },
      dont: { text: "dsDocPlainButtonDont1", demo: <PlainButtonDemo asButton /> },
    },
  ],
  related: ["button", "icon-button"],
};

function SubmitDemo() {
  const { t } = useLocale();
  return (
    <>
      <SubmitButton>{t("designSystemSampleInvite")}</SubmitButton>
      <SubmitButton pending>{t("designSystemSampleInvite")}</SubmitButton>
    </>
  );
}

export const SUBMIT_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocSubmitButtonPurpose",
  usage: "dsDocSubmitButtonUsage",
  accessibility: "dsDocSubmitButtonA11y",
  preview: (
    <Preview>
      <SubmitDemo />
    </Preview>
  ),
  props: [
    {
      name: "pending",
      type: "boolean",
      default: "false",
      description: "dsPropSubmitButtonPending",
    },
    { name: "variant / size", type: "Button props", description: "dsPropSubmitButtonVariant" },
  ],
  related: ["button", "input"],
};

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
  related: ["icon-button", "language-select"],
};

function ScaleDemo() {
  const [value, setValue] = useState<number | null>(7);
  return <ScaleButtons value={value} onChange={setValue} max={5} />;
}

export const SCALE_BUTTONS_DOC: ComponentDoc = {
  purpose: "dsDocScaleButtonsPurpose",
  usage: "dsDocScaleButtonsUsage",
  accessibility: "dsDocScaleButtonsA11y",
  preview: (
    <Preview>
      <ScaleDemo />
    </Preview>
  ),
  props: [
    {
      name: "value / onChange",
      type: "number | null",
      description: "dsPropScaleButtonsValue",
      required: true,
    },
    {
      name: "min / max",
      type: "number",
      default: "0 / 10",
      description: "dsPropScaleButtonsRange",
    },
    { name: "clearSize", type: '"xs" | "default"', description: "dsPropScaleButtonsClear" },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
  ],
  related: ["segmented-control", "button"],
};

function InfoHintDemo() {
  const { t } = useLocale();
  return (
    <InfoHint label={t("designSystemSampleInfoLabel")}>{t("designSystemSampleInfoBody")}</InfoHint>
  );
}

export const INFO_HINT_DOC: ComponentDoc = {
  purpose: "dsDocInfoHintPurpose",
  usage: "dsDocInfoHintUsage",
  accessibility: "dsDocInfoHintA11y",
  preview: (
    <Preview>
      <InfoHintDemo />
    </Preview>
  ),
  props: [
    { name: "label", type: "string", description: "dsPropInfoHintLabel", required: true },
    { name: "children", type: "ReactNode", description: "dsPropInfoHintChildren", required: true },
  ],
  related: ["tooltip", "popover"],
};

function ShortcutDemo() {
  const { t } = useLocale();
  return (
    <>
      <ShortcutKbd shortcut="commandPalette" />
      <ShortcutKbd shortcut="focusSearch" />
      <ShortcutTooltip shortcut="save">
        <Button variant="outline">{t("designSystemSampleSave")}</Button>
      </ShortcutTooltip>
    </>
  );
}

export const SHORTCUT_HINT_DOC: ComponentDoc = {
  purpose: "dsDocShortcutPurpose",
  usage: "dsDocShortcutUsage",
  accessibility: "dsDocShortcutA11y",
  preview: (
    <Preview>
      <ShortcutDemo />
    </Preview>
  ),
  props: [
    { name: "shortcut", type: "ShortcutId", description: "dsPropShortcutShortcut", required: true },
    {
      name: "ShortcutTooltip side",
      type: '"top" | "right" | "bottom" | "left"',
      description: "dsPropShortcutSide",
    },
    {
      name: "ShortcutTooltip hidden",
      type: "boolean",
      default: "false",
      description: "dsPropShortcutHidden",
    },
  ],
  related: ["tooltip", "search-field"],
};

function PermissionDemo() {
  const { t } = useLocale();
  const [state, setState] = useState<PermissionState>("inherit");
  return (
    <PermissionStateControl
      state={state}
      onChange={setState}
      hints={{ allow: t("designSystemSampleAllowHint") }}
    />
  );
}

export const PERMISSION_STATE_DOC: ComponentDoc = {
  purpose: "dsDocPermissionPurpose",
  usage: "dsDocPermissionUsage",
  accessibility: "dsDocPermissionA11y",
  preview: (
    <Preview>
      <PermissionDemo />
    </Preview>
  ),
  props: [
    {
      name: "state / onChange",
      type: '"allow" | "deny" | "inherit"',
      description: "dsPropPermissionState",
      required: true,
    },
    { name: "hints", type: "Partial<Record<state, string>>", description: "dsPropPermissionHints" },
    { name: "disabled", type: "boolean", default: "false", description: "dsPropDisabled" },
  ],
  related: ["segmented-control", "switch"],
};

function WritingLanguageDemo() {
  const [writing, setWriting] = useState<Language>("es");
  return (
    <WritingLanguageMenu
      writing={writing}
      onWriting={setWriting}
      filled={new Set<Language>(["es", "en"])}
    />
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
  props: [
    {
      name: "writing / onWriting",
      type: "es | gl | en",
      description: "dsPropWritingLanguageWriting",
      required: true,
    },
    {
      name: "filled",
      type: "ReadonlySet<Language>",
      description: "dsPropWritingLanguageFilled",
      required: true,
    },
    {
      name: "canTranslate / onTranslate",
      type: "boolean / () => void",
      description: "dsPropWritingLanguageTranslate",
    },
    { name: "size", type: '"xs"', description: "dsPropWritingLanguageSize" },
  ],
  related: ["localized-field", "markdown-field"],
};
