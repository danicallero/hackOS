"use client";

import type { Icon } from "@phosphor-icons/react";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { DotsSixVerticalIcon } from "@phosphor-icons/react/dist/csr/DotsSixVertical";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { FunnelIcon } from "@phosphor-icons/react/dist/csr/Funnel";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { StarIcon } from "@phosphor-icons/react/dist/csr/Star";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/csr/UploadSimple";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Code, DocSection, DoDont, TokenTable } from "./doc-kit";

const MEANINGS = [
  ["Plus", PlusIcon, "dsIconsUseCreate"],
  ["PencilSimple", PencilSimpleIcon, "dsIconsUseEdit"],
  ["Trash", TrashIcon, "dsIconsUseDelete"],
  ["X", XIcon, "dsIconsUseClose"],
  ["Prohibit", ProhibitIcon, "dsIconsUseRevoke"],
  ["ArrowCounterClockwise", ArrowCounterClockwiseIcon, "dsIconsUseUndo"],
  ["ClockCounterClockwise", ClockCounterClockwiseIcon, "dsIconsUseHistory"],
  ["Copy", CopyIcon, "dsIconsUseCopy"],
  ["DownloadSimple", DownloadSimpleIcon, "dsIconsUseDownload"],
  ["UploadSimple", UploadSimpleIcon, "dsIconsUseUpload"],
  ["ArrowSquareOut", ArrowSquareOutIcon, "dsIconsUseNewTab"],
  ["DotsThree", DotsThreeIcon, "dsIconsUseMore"],
  ["MagnifyingGlass", MagnifyingGlassIcon, "dsIconsUseSearch"],
  ["Funnel", FunnelIcon, "dsIconsUseFilter"],
  ["DotsSixVertical", DotsSixVerticalIcon, "dsIconsUseDrag"],
  ["CalendarBlank", CalendarBlankIcon, "dsIconsUseDate"],
  ["CalendarDots", CalendarDotsIcon, "dsIconsUseSchedule"],
  ["Warning", WarningIcon, "dsIconsUseWarning"],
  ["WarningCircle", WarningCircleIcon, "dsIconsUseError"],
] as const satisfies readonly (readonly [string, Icon, MessageKey])[];

const SIZES = [
  ["16 px", "size-4", "dsIconsSize16"],
  ["14 px", "size-3.5", "dsIconsSize14"],
  ["12 px", "size-3", "dsIconsSize12"],
] as const satisfies readonly (readonly [string, string, MessageKey])[];

export const ICON_SECTIONS: readonly { id: string; title: MessageKey }[] = [
  { id: "meaning", title: "dsIconsMeaningTitle" },
  { id: "sizes", title: "dsIconsSizesTitle" },
  { id: "guidelines", title: "designSystemSecGuidelines" },
];

export function IconsPage() {
  const { t } = useLocale();
  return (
    <div className="space-y-8">
      <DocSection id="meaning" title="dsIconsMeaningTitle">
        <TokenTable columns={["dsIconsColIcon", "dsIconsColUse", "dsIconsColName"]}>
          {MEANINGS.map(([name, Glyph, use]) => (
            <TableRow key={name}>
              <TableCell>
                <Glyph aria-hidden="true" className="size-4" />
              </TableCell>
              <TableCell className="whitespace-normal">{t(use)}</TableCell>
              <TableCell className="whitespace-normal">
                <Code>
                  {name.split(/(?=[A-Z])/).map((part) => (
                    <Fragment key={part}>
                      {part}
                      <wbr />
                    </Fragment>
                  ))}
                </Code>
              </TableCell>
            </TableRow>
          ))}
        </TokenTable>
      </DocSection>
      <DocSection id="sizes" title="dsIconsSizesTitle">
        <ul className="divide-y">
          {SIZES.map(([size, className, use]) => (
            <li key={size} className="flex items-center gap-4 py-2">
              <span className="flex w-6 justify-center">
                <PencilSimpleIcon aria-hidden="true" className={className} />
              </span>
              <span className="w-12 shrink-0 tabular-nums">{size}</span>
              <span className={cn("min-w-0", size !== "16 px" && "type-meta")}>{t(use)}</span>
            </li>
          ))}
        </ul>
      </DocSection>
      <DocSection id="guidelines" title="designSystemSecGuidelines">
        <DoDont
          items={[
            {
              rule: "dsIconsRulesHidden",
              why: "dsIconsRulesHiddenWhy",
              do: {
                text: "dsIconsRulesHiddenDo",
                demo: (
                  <Button variant="outline">
                    <DownloadSimpleIcon aria-hidden="true" />
                    {t("export")}
                  </Button>
                ),
              },
              dont: {
                text: "dsIconsRulesHiddenDont",
                demo: <DownloadSimpleIcon aria-hidden="true" className="size-4" />,
              },
            },
            {
              rule: "dsIconRuleFilled",
              why: "dsIconRuleFilledWhy",
              do: {
                text: "dsIconRuleFilledDo",
                demo: <StarIcon aria-hidden="true" weight="fill" className="size-4" />,
              },
              dont: {
                text: "dsIconRuleFilledDont",
                demo: <TrashIcon aria-hidden="true" weight="fill" className="size-4" />,
              },
            },
          ]}
        />
      </DocSection>
    </div>
  );
}
