"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { type ComponentProps, type ReactNode, useState } from "react";
import { DisclosureButton } from "@/components/common/disclosure-button";
import { MoreMenu } from "@/components/common/more-menu";
import { PlainButton } from "@/components/common/plain-button";
import { SplitButton } from "@/components/common/split-button";
import { StarButton } from "@/components/common/star-button";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { LinkButton, LinkIconButton } from "@/components/ui/link-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { BUTTON_ANATOMY } from "./button-anatomy";
import { PeoplePage } from "./button-contexts";
import {
  ICON_RULES,
  ICON_WRITING,
  LINK_NEW_TAB,
  SPLIT_MENU_RULES,
  SPLIT_WRITING,
} from "./button-rules";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  Preview,
  type PropRow,
  prop,
  requiredProp,
} from "./doc-kit";
import { BUTTON_SIZES, BUTTON_VARIANTS, union } from "./doc-props";
import { designSystemHref } from "./samples";

const settings = designSystemHref("settings");

function StarGlance() {
  const { t } = useLocale();
  const [starred, setStarred] = useState(true);
  return (
    <StarButton
      starred={starred}
      label={t("diaryFavourite")}
      onToggle={() => setStarred(!starred)}
    />
  );
}

function DisclosureGlance() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <DisclosureButton open={open} controls="button-family-disclosure" onOpenChange={setOpen}>
      {t("addAction")}
    </DisclosureButton>
  );
}

function SaveGlance() {
  const { t } = useLocale();
  return <Button>{t("saveChanges")}</Button>;
}

function Label({ text }: { text: MessageKey }) {
  const { t } = useLocale();
  return t(text);
}

function AddIcon() {
  const { t } = useLocale();
  return (
    <IconButton label={t("addAction")} variant="outline">
      <PlusIcon aria-hidden="true" />
    </IconButton>
  );
}

function SettingsIconLink({ newTab, ...look }: { newTab?: boolean } & Look) {
  const { t } = useLocale();
  return (
    <LinkIconButton
      variant="outline"
      {...look}
      label={t("designSystemViewSettings")}
      href={settings}
      newTab={newTab}
    >
      <GearSixIcon aria-hidden="true" />
    </LinkIconButton>
  );
}

type Look = Pick<ComponentProps<typeof LinkButton>, "variant" | "size" | "loading" | "disabled">;

function SettingsLink({ newTab, ...look }: { newTab?: boolean } & Look) {
  return (
    <LinkButton {...look} href={settings} newTab={newTab}>
      <Label text="designSystemViewSettings" />
    </LinkButton>
  );
}

function ExportItems() {
  const { t } = useLocale();
  return (
    <>
      <DropdownMenuItem>{t("exportAttendance")}</DropdownMenuItem>
      <DropdownMenuItem>{t("exportStaffScanStats")}</DropdownMenuItem>
    </>
  );
}

function ExportSplit({
  plain,
  ...look
}: { plain?: boolean } & Pick<
  ComponentProps<typeof SplitButton>,
  "variant" | "loading" | "disabled"
>) {
  const { t } = useLocale();
  return (
    <SplitButton {...look} menuLabel={t("otherExports")} menu={!plain && <ExportItems />}>
      <DownloadSimpleIcon aria-hidden="true" />
      {t("export")}
    </SplitButton>
  );
}

function UnrelatedSplit() {
  const { t } = useLocale();
  return (
    <SplitButton
      menuLabel={t("moreActions")}
      menu={
        <>
          <DropdownMenuItem>{t("edit")}</DropdownMenuItem>
          <DropdownMenuItem variant="destructive">{t("deleteAction")}</DropdownMenuItem>
        </>
      }
    >
      <DownloadSimpleIcon aria-hidden="true" />
      {t("export")}
    </SplitButton>
  );
}

function EqualChoices({ split }: { split?: boolean }) {
  const { t } = useLocale();
  const items = (
    <>
      <DropdownMenuItem>{t("accept")}</DropdownMenuItem>
      <DropdownMenuItem>{t("reject")}</DropdownMenuItem>
    </>
  );
  if (split)
    return (
      <SplitButton
        menuLabel={t("decide")}
        menu={<DropdownMenuItem>{t("reject")}</DropdownMenuItem>}
      >
        {t("accept")}
      </SplitButton>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          {t("decide")}
          <CaretDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>{items}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One live example per member, for the table that helps choose between them. */
export const BUTTON_GLANCES: Record<string, ReactNode> = {
  button: <SaveGlance />,
  "icon-button": <AddIcon />,
  "link-button": <SettingsLink variant="outline" />,
  "link-icon-button": <SettingsIconLink />,
  "split-button": <ExportSplit />,
  "submit-button": (
    <SubmitButton type="button">
      <Label text="send" />
    </SubmitButton>
  ),
  "more-menu": (
    <MoreMenu>
      <ExportItems />
    </MoreMenu>
  ),
  "disclosure-button": <DisclosureGlance />,
  "star-button": <StarGlance />,
  "plain-button": (
    <PlainButton className="rounded-control px-2 py-1.5 text-left hover:bg-muted">
      {"Open Campus"}
    </PlainButton>
  ),
};

const LOOK_PROPS: readonly PropRow[] = [
  {
    name: "variant",
    type: union(BUTTON_VARIANTS),
    values: BUTTON_VARIANTS,
    default: '"default"',
    description: "dsPropVariant",
  },
  booleanProp("loading", "dsPropLoading"),
  booleanProp("disabled", "dsPropDisabled"),
  prop("className", "string", "dsPropClassName"),
];
const DESTINATION_PROPS: readonly PropRow[] = [
  requiredProp("href", "string | UrlObject", "dsPropLinkButtonHref"),
  { ...booleanProp("newTab", "dsPropLinkButtonNewTab"), fixed: true },
  { ...booleanProp("reload", "dsPropLinkButtonReload"), fixed: true },
];
export const FLUSH_PROP: PropRow = {
  name: "flush",
  type: '"start" | "end"',
  description: "dsPropButtonFlush",
  fixed: true,
};
export const ICON_ONLY_PROP: PropRow = {
  name: "iconOnly",
  type: '"phone"',
  description: "dsPropButtonIconOnly",
  fixed: true,
};
const sizeProp = (values: readonly string[], initial: string): PropRow => ({
  name: "size",
  type: union(values),
  values,
  default: `"${initial}"`,
  description: "dsPropSize",
});

export const LINK_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocLinkButtonPurpose",
  usage: "dsDocLinkButtonUsage",
  accessibility: "dsDocLinkButtonA11y",
  anatomy: BUTTON_ANATOMY.linkButton,
  playground: (values) => <SettingsLink {...(values as Look)} />,
  preview: <PeoplePage actions={<SettingsLink variant="outline" />} />,
  variantNotes: [
    {
      label: "outline",
      title: "designSystemOutline",
      text: "dsVariantLinkButtonOutline",
      demo: <SettingsLink variant="outline" />,
    },
    {
      label: "default",
      title: "designSystemPrimary",
      text: "dsVariantLinkButtonDefault",
      demo: <SettingsLink />,
    },
    {
      label: "link",
      title: "designSystemLink",
      text: "dsVariantLinkButtonLink",
      demo: <SettingsLink variant="link" />,
    },
    {
      label: "newTab",
      title: "openInNewTab",
      text: "dsVariantLinkButtonNewTab",
      demo: <SettingsLink variant="outline" newTab />,
    },
  ],
  props: [
    ...DESTINATION_PROPS,
    FLUSH_PROP,
    ICON_ONLY_PROP,
    sizeProp(
      BUTTON_SIZES.filter((size) => !size.startsWith("icon")),
      "default",
    ),
    ...LOOK_PROPS,
  ],
  guidelines: [LINK_NEW_TAB],
  writing: [
    {
      rule: "dsLinkButtonRuleWhere",
      why: "dsLinkButtonRuleWhereWhy",
      do: {
        text: "dsLinkButtonRuleWhereDo",
        demo: <SettingsLink variant="outline" />,
      },
      dont: {
        text: "dsLinkButtonRuleWhereDont",
        demo: (
          <LinkButton variant="outline" href={settings}>
            <Label text="saveChanges" />
          </LinkButton>
        ),
      },
    },
  ],
  related: ["button", "button#position", "link-icon-button", "back-link"],
};

export const LINK_ICON_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocLinkIconButtonPurpose",
  usage: "dsDocLinkIconButtonUsage",
  accessibility: "dsDocLinkIconButtonA11y",
  anatomy: BUTTON_ANATOMY.linkIconButton,
  playground: ({ label, ...look }) => (
    <LinkIconButton {...(look as Look)} label={String(label)} href={settings}>
      <GearSixIcon aria-hidden="true" />
    </LinkIconButton>
  ),
  preview: <PeoplePage actions={<SettingsIconLink />} />,
  variantNotes: [
    {
      label: "outline",
      title: "designSystemOutline",
      text: "dsVariantLinkIconButtonOutline",
      demo: <SettingsIconLink />,
    },
    {
      label: "ghost",
      title: "designSystemGhost",
      text: "dsVariantLinkIconButtonGhost",
      demo: <SettingsIconLink variant="ghost" />,
    },
    {
      label: "newTab",
      title: "openInNewTab",
      text: "dsVariantLinkButtonNewTab",
      demo: <SettingsIconLink variant="ghost" newTab />,
    },
  ],
  props: [
    {
      ...requiredProp("label", "string", "dsPropIconButtonLabel"),
      sample: "designSystemViewSettings",
    },
    ...DESTINATION_PROPS,
    FLUSH_PROP,
    sizeProp(["icon", "icon-xs"], "icon"),
    ...LOOK_PROPS,
  ],
  guidelines: [
    {
      rule: "dsLinkIconButtonRuleKnown",
      why: "dsLinkIconButtonRuleKnownWhy",
      do: { text: "dsLinkIconButtonRuleKnownDo", demo: <SettingsIconLink /> },
      dont: {
        text: "dsLinkIconButtonRuleKnownDont",
        demo: (
          <LinkIconButton variant="outline" label="Open Campus" href={settings}>
            <PlusIcon aria-hidden="true" />
          </LinkIconButton>
        ),
      },
    },
    ...ICON_RULES,
  ],
  writing: ICON_WRITING,
  related: ["icon-button", "link-button"],
};

const SPLIT_VARIANTS = ["outline", "default"] as const;

export const SPLIT_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocSplitButtonPurpose",
  usage: "dsDocSplitButtonUsage",
  accessibility: "dsDocSplitButtonA11y",
  anatomy: BUTTON_ANATOMY.splitButton,
  playground: (values) => (
    <ExportSplit
      variant={values.variant as (typeof SPLIT_VARIANTS)[number]}
      loading={values.loading === true}
      disabled={values.disabled === true}
    />
  ),
  preview: <PeoplePage actions={<ExportSplit />} />,
  variantNotes: [
    {
      label: "outline",
      title: "designSystemOutline",
      text: "dsVariantSplitButtonOutline",
      demo: <ExportSplit />,
    },
    {
      label: "default",
      title: "designSystemPrimary",
      text: "dsVariantSplitButtonDefault",
      demo: <ExportSplit variant="default" />,
    },
    {
      label: "menu",
      title: "dsSplitButtonAlone",
      text: "dsVariantSplitButtonAlone",
      demo: <ExportSplit plain />,
    },
  ],
  states: (
    <Preview className="block space-y-3">
      <MatrixRow label="loading">
        <ExportSplit loading />
        <ExportSplit variant="default" loading />
      </MatrixRow>
      <MatrixRow label="disabled">
        <ExportSplit disabled />
        <ExportSplit variant="default" disabled />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("menuLabel", "string", "dsPropSplitButtonMenuLabel"),
    prop("menu", "ReactNode", "dsPropSplitButtonMenu"),
    {
      name: "variant",
      type: union(SPLIT_VARIANTS),
      values: SPLIT_VARIANTS,
      default: '"outline"',
      description: "dsPropVariant",
    },
    booleanProp("loading", "dsPropLoading"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("onClick", "(event: MouseEvent) => void", "dsPropSplitButtonOnClick"),
    prop("menuClassName", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsSplitButtonRuleSame",
      why: "dsSplitButtonRuleSameWhy",
      do: { text: "dsSplitButtonRuleSameDo", demo: <ExportSplit /> },
      dont: { text: "dsSplitButtonRuleSameDont", demo: <UnrelatedSplit /> },
    },
    {
      rule: "dsSplitButtonRuleUsual",
      why: "dsSplitButtonRuleUsualWhy",
      do: { text: "dsSplitButtonRuleUsualDo", demo: <EqualChoices /> },
      dont: { text: "dsSplitButtonRuleUsualDont", demo: <EqualChoices split /> },
    },
    ...SPLIT_MENU_RULES,
  ],
  writing: SPLIT_WRITING,
  related: ["button", "more-menu", "dropdown-menu"],
};
