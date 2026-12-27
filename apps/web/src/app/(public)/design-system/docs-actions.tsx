"use client";

import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { BUTTON_ANATOMY } from "./button-anatomy";
import { EditRow, PeoplePage } from "./button-contexts";
import { BUTTON_POSITION } from "./button-position";
import {
  BUTTON_FLUSH,
  BUTTON_REASON,
  BUTTON_WRITING,
  ICON_MAIN_ACTION,
  ICON_RULES,
  ICON_WRITING,
} from "./button-rules";
import { ButtonStateMatrix } from "./button-states";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { BUTTON_SIZES, BUTTON_VARIANTS, union } from "./doc-props";
import { FLUSH_PROP, ICON_ONLY_PROP } from "./docs-button-family";
import { designSystemHref } from "./samples";

const TEXT_SIZES = BUTTON_SIZES.filter((size) => !size.startsWith("icon"));

function ButtonSizes() {
  return (
    <Preview className="block space-y-3">
      {TEXT_SIZES.map((size) => (
        <MatrixRow key={size} label={size}>
          <SizeSample size={size} />
        </MatrixRow>
      ))}
    </Preview>
  );
}

function SizeSample({ size }: { size: (typeof TEXT_SIZES)[number] }) {
  const { t } = useLocale();
  return (
    <>
      <Button size={size}>{t("saveChanges")}</Button>
      <Button size={size} variant="outline">
        {t("cancel")}
      </Button>
    </>
  );
}

function Action({
  label,
  icon,
  ...props
}: { label: MessageKey; icon?: ReactNode } & Pick<
  ComponentProps<typeof Button>,
  "variant" | "disabled"
>) {
  const { t } = useLocale();
  return (
    <Button {...props}>
      {icon}
      {t(label)}
    </Button>
  );
}

function SelectedDemo() {
  const { t } = useLocale();
  const [unread, setUnread] = useState(true);
  return (
    <Button variant="outline" aria-pressed={unread} onClick={() => setUnread(!unread)}>
      {t("inboxUnreadOnly")}
    </Button>
  );
}

function MissingName({ blocked }: { blocked?: boolean }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="w-full space-y-3">
      <div className="space-y-2 pb-3">
        <Label htmlFor={id}>{t("name")}</Label>
        <Input
          id={id}
          readOnly
          aria-invalid={!blocked}
          aria-describedby={blocked ? undefined : `${id}-error`}
        />
        {!blocked && <FieldError id={`${id}-error`}>{t("required")}</FieldError>}
      </div>
      <Action label="saveChanges" disabled={blocked} />
    </div>
  );
}

function GoToSettings({ asButton }: { asButton?: boolean }) {
  const { t } = useLocale();
  return (
    <LinkButton variant={asButton ? "default" : "link"} href={designSystemHref("settings")}>
      {t("designSystemViewSettings")}
    </LinkButton>
  );
}

function SettingsTextLink() {
  const { t } = useLocale();
  return (
    <Link href={designSystemHref("settings")} className="underline underline-offset-4">
      {t("designSystemViewSettings")}
    </Link>
  );
}

function ButtonPlayground({ values }: { values: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Button
      variant={values.variant as (typeof BUTTON_VARIANTS)[number]}
      size={values.size as (typeof BUTTON_SIZES)[number]}
      loading={values.loading === true}
      disabled={values.disabled === true}
    >
      {t("saveChanges")}
    </Button>
  );
}

function OnePrimary({ twoPrimaries }: { twoPrimaries?: boolean }) {
  const { t } = useLocale();
  return (
    <>
      <Button>{t("saveChanges")}</Button>
      <Button variant={twoPrimaries ? "default" : "outline"}>
        {t("designSystemSampleInvitePeople")}
      </Button>
    </>
  );
}

export const BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocButtonPurpose",
  usage: "dsDocButtonUsage",
  variantNotes: [
    {
      label: "default",
      title: "designSystemPrimary",
      text: "dsVariantButtonDefault",
      demo: <Action label="saveChanges" />,
    },
    {
      label: "outline",
      title: "designSystemOutline",
      text: "dsVariantButtonOutline",
      demo: <Action variant="outline" label="export" />,
    },
    {
      label: "ghost",
      title: "designSystemGhost",
      text: "dsVariantButtonGhost",
      demo: <Action variant="ghost" label="edit" />,
    },
    {
      label: "warning",
      title: "designSystemWarning",
      text: "dsVariantButtonWarning",
      demo: <Action variant="warning" label="pause" />,
    },
    {
      label: "destructive",
      title: "designSystemDestructive",
      text: "dsVariantButtonDestructive",
      demo: <Action variant="destructive" label="deleteAction" />,
    },
    {
      label: "link",
      title: "designSystemLink",
      text: "dsVariantButtonLink",
      demo: <GoToSettings />,
    },
    {
      label: "aria-pressed",
      title: "dsButtonSelected",
      text: "dsVariantButtonSelected",
      demo: <SelectedDemo />,
    },
  ],
  anatomy: BUTTON_ANATOMY.button,
  position: BUTTON_POSITION,
  writing: BUTTON_WRITING,
  related: ["action-group", "form-actions", "alert-modal"],
  accessibility: "dsDocButtonA11y",
  playground: (values) => <ButtonPlayground values={values} />,
  preview: <PeoplePage actions={<Action variant="outline" label="export" />} />,
  variants: <ButtonSizes />,
  states: <ButtonStateMatrix />,
  props: [
    {
      name: "variant",
      type: union(BUTTON_VARIANTS),
      values: BUTTON_VARIANTS,
      default: '"default"',
      description: "dsPropVariant",
    },
    {
      name: "size",
      type: union(BUTTON_SIZES),
      values: TEXT_SIZES,
      default: '"default"',
      description: "dsPropSize",
    },
    FLUSH_PROP,
    ICON_ONLY_PROP,
    booleanProp("loading", "dsPropLoading"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("type", '"submit" | "button" | "reset"', "dsPropButtonType", '"submit"'),
    prop("onClick", "(event: MouseEvent) => void", "dsPropButtonOnClick"),
    { ...booleanProp("asChild", "dsPropAsChild"), fixed: true },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsButtonRulePrimary",
      why: "dsButtonRulePrimaryWhy",
      do: { text: "dsDocButtonDo2", demo: <OnePrimary /> },
      dont: { text: "dsDocButtonDont1", demo: <OnePrimary twoPrimaries /> },
    },
    {
      rule: "dsButtonRuleDisabled",
      why: "dsButtonRuleDisabledWhy",
      do: { text: "dsButtonRuleDisabledDo", demo: <MissingName /> },
      dont: { text: "dsButtonRuleDisabledDont", demo: <MissingName blocked /> },
    },
    BUTTON_REASON,
    BUTTON_FLUSH,
    {
      rule: "dsButtonRuleDanger",
      why: "dsButtonRuleDangerWhy",
      do: {
        text: "dsButtonRuleDangerDo",
        demo: <Action variant="outline" label="deleteAction" />,
      },
      dont: {
        text: "dsButtonRuleDangerDont",
        demo: <Action variant="destructive" label="deleteAction" />,
      },
    },
    {
      rule: "dsButtonRuleIcon",
      why: "dsButtonRuleIconWhy",
      do: {
        text: "dsButtonRuleIconDo",
        demo: (
          <Action label="designSystemSampleInvitePeople" icon={<PlusIcon aria-hidden="true" />} />
        ),
      },
      dont: {
        text: "dsButtonRuleIconDont",
        demo: <Action label="saveChanges" icon={<GearSixIcon aria-hidden="true" />} />,
      },
    },
    {
      rule: "dsButtonRuleLink",
      why: "dsButtonRuleLinkWhy",
      do: { text: "dsButtonRuleLinkDo", demo: <SettingsTextLink /> },
      dont: { text: "dsButtonRuleLinkDont", demo: <GoToSettings asButton /> },
    },
    {
      rule: "dsRuleAppButtons",
      why: "dsRuleAppButtonsWhy",
      do: { text: "dsRuleAppButtonsDo" },
      dont: { text: "dsRuleAppButtonsDont" },
    },
  ],
};

function IconSample(look: Pick<ComponentProps<typeof IconButton>, "variant" | "size">) {
  const { t } = useLocale();
  return (
    <IconButton {...look} label={t("addAction")}>
      <PlusIcon aria-hidden="true" />
    </IconButton>
  );
}

function IconButtonMatrix() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-3">
      {BUTTON_VARIANTS.map((variant) => {
        const Icon = variant === "destructive" ? TrashIcon : PlusIcon;
        const label = t(variant === "destructive" ? "deleteAction" : "addAction");
        return (
          <MatrixRow key={variant} label={variant}>
            <IconButton label={label} variant={variant}>
              <Icon aria-hidden="true" />
            </IconButton>
            <IconButton label={label} variant={variant} size="icon-xs">
              <Icon aria-hidden="true" />
            </IconButton>
          </MatrixRow>
        );
      })}
    </Preview>
  );
}

function IconButtonStates() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-3">
      {(["default", "loading", "disabled"] as const).map((state) => (
        <MatrixRow key={state} label={state}>
          <IconButton
            label={t("addAction")}
            variant="outline"
            loading={state === "loading"}
            disabled={state === "disabled"}
          >
            <PlusIcon aria-hidden="true" />
          </IconButton>
        </MatrixRow>
      ))}
    </Preview>
  );
}

function GlyphGuideline({ rare }: { rare?: boolean }) {
  const { t } = useLocale();
  return (
    <IconButton label={t(rare ? "duplicateMergeAction" : "addAction")} variant="outline">
      {rare ? <ArrowsMergeIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
    </IconButton>
  );
}

function GlyphSize({ byHand = false }: { byHand?: boolean }) {
  const { t } = useLocale();
  return (
    <>
      <IconButton label={t("addAction")} variant="outline">
        <PlusIcon aria-hidden="true" />
      </IconButton>
      <IconButton label={t("deleteAction")} variant="outline">
        <TrashIcon aria-hidden="true" className={byHand ? "size-6" : undefined} />
      </IconButton>
    </>
  );
}

export const ICON_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocIconButtonPurpose",
  usage: "dsDocIconButtonUsage",
  related: ["button", "link-icon-button", "more-menu", "star-button", "tooltip"],
  accessibility: "dsDocIconButtonA11y",
  anatomy: BUTTON_ANATOMY.iconButton,
  playground: (values) => (
    <IconButton
      label={String(values.label)}
      variant={values.variant as (typeof BUTTON_VARIANTS)[number]}
      size={values.size as "icon" | "icon-xs"}
      loading={values.loading === true}
      disabled={values.disabled === true}
    >
      <PlusIcon aria-hidden="true" />
    </IconButton>
  ),
  preview: (
    <PeoplePage
      actions={<IconSample variant="outline" />}
      rowAction={(name) => <EditRow name={name} />}
    />
  ),
  variantNotes: [
    {
      label: "outline",
      title: "designSystemOutline",
      text: "dsVariantIconButtonOutline",
      demo: <IconSample variant="outline" />,
    },
    {
      label: "ghost",
      title: "designSystemGhost",
      text: "dsVariantIconButtonGhost",
      demo: <IconSample variant="ghost" />,
    },
    {
      label: "icon-xs",
      title: "dsIconButtonSmall",
      text: "dsVariantIconButtonSmall",
      demo: <IconSample variant="ghost" size="icon-xs" />,
    },
  ],
  variants: <IconButtonMatrix />,
  states: <IconButtonStates />,
  props: [
    { ...requiredProp("label", "string", "dsPropIconButtonLabel"), sample: "addAction" },
    {
      name: "variant",
      type: union(BUTTON_VARIANTS),
      values: BUTTON_VARIANTS,
      default: '"default"',
      description: "dsPropVariant",
    },
    {
      name: "size",
      type: '"icon" | "icon-xs"',
      values: ["icon", "icon-xs"],
      default: '"icon"',
      description: "dsPropSize",
    },
    FLUSH_PROP,
    booleanProp("loading", "dsPropIconButtonLoading"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("onClick", "(event: MouseEvent) => void", "dsPropButtonOnClick"),
    { ...booleanProp("asChild", "dsPropAsChild"), fixed: true },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsIconButtonRuleKnown",
      why: "dsIconButtonRuleKnownWhy",
      do: { text: "dsDocIconButtonDo1", demo: <GlyphGuideline /> },
      dont: { text: "dsDocIconButtonDont1", demo: <GlyphGuideline rare /> },
    },
    {
      rule: "dsRuleIconButtonSize",
      why: "dsRuleIconButtonSizeWhy",
      do: { text: "dsRuleIconButtonSizeDo", demo: <GlyphSize /> },
      dont: { text: "dsRuleIconButtonSizeDont", demo: <GlyphSize byHand /> },
    },
    ICON_MAIN_ACTION,
    ...ICON_RULES,
  ],
  writing: ICON_WRITING,
};
