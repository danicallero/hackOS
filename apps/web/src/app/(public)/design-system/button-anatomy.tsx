"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import type { ReactNode } from "react";
import { DisclosureButton } from "@/components/common/disclosure-button";
import { MoreMenu } from "@/components/common/more-menu";
import { PlainButton } from "@/components/common/plain-button";
import { SplitButton } from "@/components/common/split-button";
import { StarButton } from "@/components/common/star-button";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { LinkButton, LinkIconButton } from "@/components/ui/link-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { Anatomy, type AnatomyPart } from "./doc-anatomy";
import { designSystemHref } from "./samples";

const settings = designSystemHref("settings");

function Text({ of }: { of: MessageKey }) {
  const { t } = useLocale();
  return <span data-label="">{t(of)}</span>;
}

/** The accessible name, drawn: a real tooltip needs a pointer over it. */
export function NameTag({ name }: { name: MessageKey }) {
  const { t } = useLocale();
  return (
    <span
      data-name=""
      className="rounded-control bg-foreground px-2 py-1 text-xs text-background whitespace-nowrap"
    >
      {t(name)}
    </span>
  );
}

export function Named({ name, children }: { name: MessageKey; children: ReactNode }) {
  return (
    <span className="inline-flex flex-col items-center gap-2">
      {children}
      <NameTag name={name} />
    </span>
  );
}

/** An open menu that stays in place, so its items can be read in the page. */
export function MenuPicture({ items }: { items: readonly MessageKey[] }) {
  const { t } = useLocale();
  return (
    <ul data-menu="" className="rounded-overlay border bg-popover p-1 shadow-overlay">
      {items.map((item) => (
        <li key={item} className="px-2 py-1.5 text-sm">
          {t(item)}
        </li>
      ))}
    </ul>
  );
}

export function SplitWithMenu({ items }: { items: readonly MessageKey[] }) {
  const { t } = useLocale();
  return (
    <div className="flex flex-col items-end gap-1">
      <SplitButton menuLabel={t("otherExports")} menu={<MenuPicture items={items} />}>
        <DownloadSimpleIcon aria-hidden="true" />
        {t("export")}
      </SplitButton>
      <MenuPicture items={items} />
    </div>
  );
}

function IconFigure({ kind }: { kind: "action" | "link" | "star" }) {
  const { t } = useLocale();
  if (kind === "star")
    return (
      <Named name="diaryFavourite">
        <StarButton starred label={t("diaryFavourite")} variant="outline" onToggle={() => {}} />
      </Named>
    );
  if (kind === "link")
    return (
      <Named name="designSystemViewSettings">
        <LinkIconButton variant="outline" label={t("designSystemViewSettings")} href={settings}>
          <GearSixIcon aria-hidden="true" />
        </LinkIconButton>
      </Named>
    );
  return (
    <Named name="dsSampleEditProject">
      <IconButton variant="outline" label={t("dsSampleEditProject")}>
        <PencilSimpleIcon aria-hidden="true" />
      </IconButton>
    </Named>
  );
}

function MoreMenuFigure() {
  return (
    <div className="flex flex-col items-end gap-1">
      <MoreMenu>{null}</MoreMenu>
      <MenuPicture items={["export", "dsSampleEditProject", "deleteAction"]} />
    </div>
  );
}

function DisclosureFigure() {
  return (
    <div className="space-y-2">
      <DisclosureButton open controls="anatomy-region" onOpenChange={() => {}}>
        <Text of="designSystemSampleInvitePeople" />
      </DisclosureButton>
      <div id="anatomy-region">
        <Input readOnly value="ada@example.com" />
      </div>
    </div>
  );
}

const AREA: AnatomyPart = {
  name: "dsPartArea",
  text: "dsPartAreaText",
  target: "button, a",
  below: true,
};
const LABEL: AnatomyPart = {
  name: "dsPartLabel",
  text: "dsPartLabelText",
  target: "[data-label]",
};
const NAME: AnatomyPart = {
  name: "dsPartName",
  text: "dsPartNameText",
  target: "[data-name]",
  below: true,
};
const ONLY_ICON: AnatomyPart = {
  name: "dsPartOnlyIcon",
  text: "dsPartOnlyIconText",
  target: "svg",
};
const ARROW_BUTTON = '[data-slot="split-button"] > button:last-of-type';

const BUTTON_PARTS: readonly AnatomyPart[] = [
  { name: "dsPartIcon", text: "dsPartIconText", target: "svg" },
  LABEL,
  AREA,
];
const ICON_PARTS: readonly AnatomyPart[] = [ONLY_ICON, NAME];
const LINK_PARTS: readonly AnatomyPart[] = [
  { name: "dsPartPlace", text: "dsPartPlaceText", target: "[data-label]" },
  { name: "dsPartNewTab", text: "dsPartNewTabText", target: "svg" },
  AREA,
];
const SPLIT_PARTS: readonly AnatomyPart[] = [
  {
    name: "dsPartMain",
    text: "dsPartMainText",
    target: '[data-slot="split-button"] > button:first-of-type',
  },
  { name: "dsPartDivider", text: "dsPartDividerText", target: ARROW_BUTTON, edge: true },
  { name: "dsPartArrow", text: "dsPartArrowText", target: ARROW_BUTTON },
  { name: "dsPartMenu", text: "dsPartSplitMenuText", target: "[data-menu]", below: true },
];
const SUBMIT_PARTS: readonly AnatomyPart[] = [
  {
    name: "dsPartSpinner",
    text: "dsPartSpinnerText",
    target: '[data-slot="button-spinner"]',
  },
  LABEL,
  AREA,
];
const MORE_MENU_PARTS: readonly AnatomyPart[] = [
  { name: "dsPartDots", text: "dsPartDotsText", target: "button" },
  { name: "dsPartMenu", text: "dsPartMoreMenuText", target: "[data-menu]", below: true },
];
const DISCLOSURE_PARTS: readonly AnatomyPart[] = [
  LABEL,
  { name: "dsPartCaret", text: "dsPartCaretText", target: "svg" },
  { name: "dsPartRegion", text: "dsPartRegionText", target: "input", below: true },
];
const STAR_PARTS: readonly AnatomyPart[] = [
  { name: "dsPartStar", text: "dsPartStarText", target: "svg" },
  NAME,
];
const PLAIN_PARTS: readonly AnatomyPart[] = [
  { name: "dsPartContent", text: "dsPartContentText", target: "[data-label]" },
  AREA,
];

export const BUTTON_ANATOMY = {
  button: (
    <Anatomy parts={BUTTON_PARTS}>
      <Button>
        <PlusIcon aria-hidden="true" />
        <Text of="designSystemSampleInvitePeople" />
      </Button>
    </Anatomy>
  ),
  iconButton: (
    <Anatomy parts={ICON_PARTS}>
      <IconFigure kind="action" />
    </Anatomy>
  ),
  linkButton: (
    <Anatomy parts={LINK_PARTS}>
      <LinkButton variant="outline" href={settings} newTab>
        <Text of="designSystemViewSettings" />
      </LinkButton>
    </Anatomy>
  ),
  linkIconButton: (
    <Anatomy parts={ICON_PARTS}>
      <IconFigure kind="link" />
    </Anatomy>
  ),
  splitButton: (
    <Anatomy parts={SPLIT_PARTS}>
      <SplitWithMenu items={["exportAttendance", "exportStaffScanStats"]} />
    </Anatomy>
  ),
  submitButton: (
    <Anatomy parts={SUBMIT_PARTS}>
      <SubmitButton pending type="button">
        <Text of="saveChanges" />
      </SubmitButton>
    </Anatomy>
  ),
  moreMenu: (
    <Anatomy parts={MORE_MENU_PARTS}>
      <MoreMenuFigure />
    </Anatomy>
  ),
  disclosureButton: (
    <Anatomy parts={DISCLOSURE_PARTS}>
      <DisclosureFigure />
    </Anatomy>
  ),
  starButton: (
    <Anatomy parts={STAR_PARTS}>
      <IconFigure kind="star" />
    </Anatomy>
  ),
  plainButton: (
    <Anatomy parts={PLAIN_PARTS}>
      <PlainButton className="flex w-full max-w-60 items-center rounded-control bg-muted px-3 py-3 text-left">
        <span data-label="">Open Campus</span>
      </PlainButton>
    </Anatomy>
  ),
} as const;
