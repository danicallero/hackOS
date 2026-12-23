"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { SplitButton } from "@/components/common/split-button";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { LinkButton } from "@/components/ui/link-button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { MenuPicture, Named, NameTag, SplitWithMenu } from "./button-anatomy";
import type { Guideline } from "./doc-kit";
import { designSystemHref } from "./samples";

function Say({ label, clipped }: { label: MessageKey; clipped?: boolean }) {
  const { t } = useLocale();
  return (
    <Button className={cn(clipped && "max-w-28")}>
      <span className={cn(clipped && "truncate")}>{t(label)}</span>
    </Button>
  );
}

function NothingToExport({ hidden }: { hidden?: boolean }) {
  const { t } = useLocale();
  const button = (
    <Button variant="outline" disabled>
      {t("export")}
    </Button>
  );
  if (hidden) return <Named name="dsSampleNothingToExport">{button}</Named>;
  return (
    <>
      {button}
      <p className="text-sm">{t("dsSampleNothingToExport")}</p>
    </>
  );
}

function Answers({ vague }: { vague?: boolean }) {
  const { t } = useLocale();
  return (
    <>
      <Button variant="outline">{t(vague ? "noLabel" : "cancel")}</Button>
      <Button variant="destructive">{t(vague ? "yesLabel" : "deleteAction")}</Button>
    </>
  );
}

function CloseAndDelete({ same }: { same?: boolean }) {
  const { t } = useLocale();
  const Delete = same ? XIcon : TrashIcon;
  return (
    <>
      <Named name="close">
        <IconButton variant="outline" label={t("close")}>
          <XIcon aria-hidden="true" />
        </IconButton>
      </Named>
      <Named name="deleteAction">
        <IconButton variant="outline" label={t("deleteAction")}>
          <Delete aria-hidden="true" />
        </IconButton>
      </Named>
    </>
  );
}

function EditIcon({ name, filled }: { name: MessageKey; filled?: boolean }) {
  const { t } = useLocale();
  return (
    <IconButton variant="outline" label={t(name)}>
      <PencilSimpleIcon aria-hidden="true" weight={filled ? "fill" : "regular"} />
    </IconButton>
  );
}

function MainAction({ iconOnly }: { iconOnly?: boolean }) {
  const { t } = useLocale();
  return (
    <>
      <EditIcon name="dsSampleEditProject" />
      {iconOnly ? (
        <IconButton label={t("designSystemSampleInvitePeople")}>
          <PlusIcon aria-hidden="true" />
        </IconButton>
      ) : (
        <Say label="designSystemSampleInvitePeople" />
      )}
    </>
  );
}

function MarkedStar() {
  const { t } = useLocale();
  return (
    <IconButton variant="outline" label={t("diaryFavourite")}>
      <StarIcon aria-hidden="true" weight="fill" className="text-warning" />
    </IconButton>
  );
}

function SettingsLink({ newTab }: { newTab?: boolean }) {
  const { t } = useLocale();
  return (
    <LinkButton variant="outline" href={designSystemHref("settings")} newTab={newTab}>
      {t("designSystemViewSettings")}
    </LinkButton>
  );
}

function Split({ arrow, width }: { arrow: MessageKey; width?: string }) {
  const { t } = useLocale();
  return (
    <span className={width}>
      <SplitButton menuLabel={t(arrow)} menu={<MenuPicture items={["exportAttendance"]} />}>
        {t("export")}
      </SplitButton>
    </span>
  );
}

export const BUTTON_REASON: Guideline = {
  rule: "dsButtonRuleReason",
  why: "dsButtonRuleReasonWhy",
  do: { text: "dsButtonRuleReasonDo", demo: <NothingToExport /> },
  dont: { text: "dsButtonRuleReasonDont", demo: <NothingToExport hidden /> },
};

function UnderAList({ flush }: { flush?: "start" }) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-60">
      <p className="border-b py-2 text-sm">{t("designSystemSampleTeam")}</p>
      <Button variant="ghost" flush={flush}>
        <PlusIcon aria-hidden="true" />
        {t("addOption")}
      </Button>
    </div>
  );
}

export const BUTTON_FLUSH: Guideline = {
  rule: "dsButtonRuleFlush",
  why: "dsButtonRuleFlushWhy",
  do: { text: "dsButtonRuleFlushDo", demo: <UnderAList flush="start" /> },
  dont: { text: "dsButtonRuleFlushDont", demo: <UnderAList /> },
};

export const BUTTON_WRITING: readonly Guideline[] = [
  {
    rule: "dsButtonRuleLabel",
    why: "dsButtonRuleLabelWhy",
    do: { text: "dsDocButtonDo1", demo: <Say label="designSystemSampleInvitePeople" /> },
    dont: { text: "dsDocButtonDont2", demo: <Say label="confirm" /> },
  },
  {
    rule: "dsButtonRuleCase",
    why: "dsButtonRuleCaseWhy",
    do: { text: "dsButtonRuleCaseDo", demo: <Say label="saveChanges" /> },
    dont: { text: "dsButtonRuleCaseDont", demo: <Say label="dsSampleShoutedLabel" /> },
  },
  {
    rule: "dsButtonRuleYes",
    why: "dsButtonRuleYesWhy",
    do: { text: "dsButtonRuleYesDo", demo: <Answers /> },
    dont: { text: "dsButtonRuleYesDont", demo: <Answers vague /> },
  },
  {
    rule: "dsButtonRuleLong",
    why: "dsButtonRuleLongWhy",
    do: { text: "dsButtonRuleLongDo", demo: <Say label="activityAttendanceExport" /> },
    dont: { text: "dsButtonRuleLongDont", demo: <Say label="activityAttendanceExport" clipped /> },
  },
];

/** For every button that shows only an icon, whether it acts or links. */
export const ICON_RULES: readonly Guideline[] = [
  {
    rule: "dsIconRuleMeaning",
    why: "dsIconRuleMeaningWhy",
    do: { text: "dsIconRuleMeaningDo", demo: <CloseAndDelete /> },
    dont: { text: "dsIconRuleMeaningDont", demo: <CloseAndDelete same /> },
  },
  {
    rule: "dsIconRuleFilled",
    why: "dsIconRuleFilledWhy",
    do: { text: "dsIconRuleFilledDo", demo: <MarkedStar /> },
    dont: { text: "dsIconRuleFilledDont", demo: <EditIcon name="edit" filled /> },
  },
];

export const ICON_MAIN_ACTION: Guideline = {
  rule: "dsIconRuleWords",
  why: "dsIconRuleWordsWhy",
  do: { text: "dsIconRuleWordsDo", demo: <MainAction /> },
  dont: { text: "dsIconRuleWordsDont", demo: <MainAction iconOnly /> },
};

export const ICON_WRITING: readonly Guideline[] = [
  {
    rule: "dsIconRuleObject",
    why: "dsIconRuleObjectWhy",
    do: {
      text: "dsIconRuleObjectDo",
      demo: (
        <Named name="dsSampleEditProject">
          <EditIcon name="dsSampleEditProject" />
        </Named>
      ),
    },
    dont: {
      text: "dsIconRuleObjectDont",
      demo: (
        <Named name="edit">
          <EditIcon name="edit" />
        </Named>
      ),
    },
  },
];

export const LINK_NEW_TAB: Guideline = {
  rule: "dsLinkButtonRuleTab",
  why: "dsLinkButtonRuleTabWhy",
  do: { text: "dsLinkButtonRuleTabDo", demo: <SettingsLink newTab /> },
  dont: { text: "dsLinkButtonRuleTabDont", demo: <SettingsLink /> },
};

export const SPLIT_MENU_RULES: readonly Guideline[] = [
  {
    rule: "dsSplitButtonRuleSix",
    why: "dsSplitButtonRuleSixWhy",
    do: {
      text: "dsSplitButtonRuleSixDo",
      demo: <SplitWithMenu items={["exportAttendance", "exportStaffScanStats"]} />,
    },
    dont: {
      text: "dsSplitButtonRuleSixDont",
      demo: (
        <SplitWithMenu
          items={[
            "exportAttendance",
            "exportStaffScanStats",
            "presenceExportTitle",
            "activityAttendanceExport",
            "exportMenuProjects",
            "exportMenuEvaluations",
            "certificateUdcCsv",
          ]}
        />
      ),
    },
  },
  {
    rule: "dsSplitButtonRuleRepeat",
    why: "dsSplitButtonRuleRepeatWhy",
    do: {
      text: "dsSplitButtonRuleRepeatDo",
      demo: <SplitWithMenu items={["exportAttendance"]} />,
    },
    dont: {
      text: "dsSplitButtonRuleRepeatDont",
      demo: <SplitWithMenu items={["export", "exportAttendance"]} />,
    },
  },
  {
    rule: "dsSplitButtonRuleTouch",
    why: "dsSplitButtonRuleTouchWhy",
    do: {
      text: "dsSplitButtonRuleTouchDo",
      demo: <Split arrow="otherExports" width="[&_button]:h-11 [&_button:last-of-type]:w-11" />,
    },
    dont: {
      text: "dsSplitButtonRuleTouchDont",
      demo: <Split arrow="otherExports" width="[&_button]:h-11 [&_button:last-of-type]:w-5" />,
    },
  },
];

export const SPLIT_WRITING: readonly Guideline[] = [
  {
    rule: "dsSplitButtonRuleName",
    why: "dsSplitButtonRuleNameWhy",
    do: {
      text: "dsSplitButtonRuleNameDo",
      demo: (
        <>
          <Split arrow="otherExports" />
          <NameTag name="otherExports" />
        </>
      ),
    },
    dont: {
      text: "dsSplitButtonRuleNameDont",
      demo: (
        <>
          <Split arrow="moreActions" />
          <NameTag name="moreActions" />
        </>
      ),
    },
  },
];
