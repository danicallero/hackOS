"use client";

import { ArrowsMergeIcon } from "@phosphor-icons/react/dist/csr/ArrowsMerge";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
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
import { designSystemHref } from "./samples";

const TEXT_SIZES = BUTTON_SIZES.filter((size) => !size.startsWith("icon"));

const VARIANT_ACTION = {
  default: "saveChanges",
  secondary: "export",
  outline: "cancel",
  ghost: "edit",
  destructive: "deleteAction",
  link: "editAnswers",
} as const satisfies Record<(typeof BUTTON_VARIANTS)[number], MessageKey>;

function ButtonPreview() {
  const { t } = useLocale();
  return (
    <Preview>
      <Button>{t("saveChanges")}</Button>
      <Button variant="outline">{t("cancel")}</Button>
    </Preview>
  );
}

function ButtonMatrix() {
  const { t } = useLocale();
  return (
    <Preview className="block space-y-3">
      {BUTTON_VARIANTS.map((variant) => (
        <MatrixRow key={variant} label={variant}>
          <Button variant={variant}>{t(VARIANT_ACTION[variant])}</Button>
        </MatrixRow>
      ))}
      <MatrixRow label="size">
        {TEXT_SIZES.map((size) => (
          <Button key={size} variant="outline" size={size}>
            {size}
          </Button>
        ))}
      </MatrixRow>
      <MatrixRow label="asChild">
        <Button asChild variant="link">
          <Link href={designSystemHref("form")}>{t("editAnswers")}</Link>
        </Button>
      </MatrixRow>
    </Preview>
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

function LabelledAction({ label }: { label: MessageKey }) {
  const { t } = useLocale();
  return <Button>{t(label)}</Button>;
}

export const BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocButtonPurpose",
  usage: "dsDocButtonUsage",
  variantNotes: [
    { label: "default", text: "dsVariantButtonDefault" },
    { label: "secondary", text: "dsVariantButtonSecondary" },
    { label: "outline", text: "dsVariantButtonOutline" },
    { label: "ghost", text: "dsVariantButtonGhost" },
    { label: "destructive", text: "dsVariantButtonDestructive" },
    { label: "link", text: "dsVariantButtonLink" },
  ],
  related: ["icon-button", "plain-button", "submit-button", "alert-modal"],
  accessibility: "dsDocButtonA11y",
  playground: (values) => <ButtonPlayground values={values} />,
  preview: <ButtonPreview />,
  variants: <ButtonMatrix />,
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
    booleanProp("loading", "dsPropLoading"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("type", '"submit" | "button" | "reset"', "dsPropButtonType", '"submit"'),
    prop("onClick", "(event: MouseEvent) => void", "dsPropButtonOnClick"),
    { ...booleanProp("asChild", "dsPropAsChild"), fixed: true },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocButtonDo2", demo: <OnePrimary /> },
      dont: { text: "dsDocButtonDont1", demo: <OnePrimary twoPrimaries /> },
    },
    {
      do: {
        text: "dsDocButtonDo1",
        demo: <LabelledAction label="designSystemSampleInvitePeople" />,
      },
      dont: { text: "dsDocButtonDont2", demo: <LabelledAction label="confirm" /> },
    },
  ],
};

function IconButtonPreview() {
  const { t } = useLocale();
  return (
    <Preview>
      <IconButton label={t("addAction")} variant="outline">
        <PlusIcon aria-hidden="true" />
      </IconButton>
      <IconButton label={t("deleteAction")} variant="ghost">
        <TrashIcon aria-hidden="true" />
      </IconButton>
    </Preview>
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
      <MatrixRow label="asChild">
        <IconButton asChild variant="outline" label={t("designSystemViewSettings")}>
          <Link href={designSystemHref("settings")}>
            <GearSixIcon aria-hidden="true" />
          </Link>
        </IconButton>
      </MatrixRow>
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

export const ICON_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocIconButtonPurpose",
  usage: "dsDocIconButtonUsage",
  related: ["button", "more-menu", "tooltip"],
  accessibility: "dsDocIconButtonA11y",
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
  preview: <IconButtonPreview />,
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
    booleanProp("loading", "dsPropIconButtonLoading"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("onClick", "(event: MouseEvent) => void", "dsPropButtonOnClick"),
    { ...booleanProp("asChild", "dsPropAsChild"), fixed: true },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocIconButtonDo1", demo: <GlyphGuideline /> },
      dont: { text: "dsDocIconButtonDont1", demo: <GlyphGuideline rare /> },
    },
  ],
};
