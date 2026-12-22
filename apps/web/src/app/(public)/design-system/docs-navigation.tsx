"use client";

import { TagIcon } from "@phosphor-icons/react/dist/csr/Tag";
import { useState } from "react";
import { FilterMenu } from "@/components/common/filter-menu";
import { RangePager } from "@/components/common/range-pager";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, Preview, requiredProp, textGuideline } from "./doc-kit";

function FilterDemo() {
  const { t } = useLocale();
  const [roles, setRoles] = useState<string[]>(["organizer"]);
  const [status, setStatus] = useState("all");
  return (
    <FilterMenu
      filters={[
        {
          id: "role",
          label: t("designSystemSampleRole"),
          icon: TagIcon,
          type: "multiple",
          value: roles,
          onChange: setRoles,
          options: [
            { value: "organizer", label: t("designSystemSampleOrganizer"), count: 4 },
            { value: "volunteer", label: t("designSystemSampleVolunteer"), count: 18 },
          ],
        },
        {
          id: "status",
          label: t("designSystemSampleStatus"),
          icon: TagIcon,
          type: "single",
          value: status,
          resetValue: "all",
          onChange: setStatus,
          options: [
            { value: "all", label: t("designSystemSampleAll") },
            { value: "pending", label: t("designSystemSamplePending"), tone: "warning" },
          ],
        },
      ]}
    />
  );
}

export const FILTER_MENU_DOC: ComponentDoc = {
  purpose: "dsDocFilterMenuPurpose",
  usage: "dsDocFilterMenuUsage",
  accessibility: "dsDocFilterMenuA11y",
  preview: (
    <Preview>
      <FilterDemo />
    </Preview>
  ),
  props: [
    requiredProp("filters", "FilterDefinition[]", "dsPropFilterMenuFilters"),
    requiredProp("filters[].type", '"single" | "multiple"', "dsPropFilterMenuType"),
    requiredProp(
      "filters[].options",
      "{ value, label, tone?, count? }[]",
      "dsPropFilterMenuOptions",
    ),
    {
      name: "scrollChips",
      type: "boolean",
      default: "false",
      description: "dsPropFilterMenuScroll",
    },
  ],
  guidelines: [textGuideline("dsDocFilterMenuDo1", "dsDocFilterMenuDont1")],
  related: ["search-field", "range-pager", "empty-state"],
};

function PagerDemo() {
  const [offset, setOffset] = useState(25);
  return <RangePager offset={offset} pageSize={25} total={120} onOffsetChange={setOffset} />;
}

export const RANGE_PAGER_DOC: ComponentDoc = {
  purpose: "dsDocRangePagerPurpose",
  usage: "dsDocRangePagerUsage",
  accessibility: "dsDocRangePagerA11y",
  preview: (
    <Preview className="block">
      <PagerDemo />
    </Preview>
  ),
  props: [
    requiredProp("offset / pageSize / total", "number", "dsPropRangePagerNumbers"),
    requiredProp("onOffsetChange", "(offset) => void", "dsPropRangePagerChange"),
  ],
  related: ["filter-menu", "search-field"],
};
