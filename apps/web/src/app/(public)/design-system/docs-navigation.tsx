"use client";

import { TagIcon } from "@phosphor-icons/react/dist/csr/Tag";
import { useState } from "react";
import { FilterMenu } from "@/components/common/filter-menu";
import { RangePager } from "@/components/common/range-pager";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, Preview } from "./doc-kit";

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
    {
      name: "filters",
      type: "FilterDefinition[]",
      description: "dsPropFilterMenuFilters",
      required: true,
    },
    {
      name: "filters[].type",
      type: '"single" | "multiple"',
      description: "dsPropFilterMenuType",
      required: true,
    },
    {
      name: "filters[].options",
      type: "{ value, label, tone?, count? }[]",
      description: "dsPropFilterMenuOptions",
      required: true,
    },
    {
      name: "scrollChips",
      type: "boolean",
      default: "false",
      description: "dsPropFilterMenuScroll",
    },
  ],
  guidelines: [{ do: { text: "dsDocFilterMenuDo1" }, dont: { text: "dsDocFilterMenuDont1" } }],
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
    {
      name: "offset / pageSize / total",
      type: "number",
      description: "dsPropRangePagerNumbers",
      required: true,
    },
    {
      name: "onOffsetChange",
      type: "(offset) => void",
      description: "dsPropRangePagerChange",
      required: true,
    },
  ],
  related: ["filter-menu", "search-field"],
};
