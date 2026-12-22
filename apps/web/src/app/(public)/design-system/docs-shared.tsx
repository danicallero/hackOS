"use client";

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { CopyValue } from "@/components/common/copy-value";
import { InlineTextCell } from "@/components/common/editable-cells";
import { Meter } from "@/components/common/meter";
import { MoreMenu } from "@/components/common/more-menu";
import { SponsorSheet } from "@/components/common/sponsor-sheet/sponsor-sheet";
import type { SheetColumn, SheetDraft, SheetRow } from "@/components/common/sponsor-sheet/types";
import { StarButton } from "@/components/common/star-button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  Preview,
  prop,
  requiredProp,
  textGuideline,
} from "./doc-kit";

function MenuItems() {
  const { t } = useLocale();
  return (
    <>
      <DropdownMenuItem>{t("designSystemSampleEdit")}</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive">{t("deleteAction")}</DropdownMenuItem>
    </>
  );
}

export const MORE_MENU_DOC: ComponentDoc = {
  purpose: "dsDocMoreMenuPurpose",
  usage: "dsDocMoreMenuUsage",
  accessibility: "dsDocMoreMenuA11y",
  preview: (
    <Preview>
      <MoreMenu>
        <MenuItems />
      </MoreMenu>
      <MoreMenu variant="ghost" size="icon-xs">
        <MenuItems />
      </MoreMenu>
    </Preview>
  ),
  playground: ({ showLabel, loading }) => (
    <MoreMenu showLabel={Boolean(showLabel)} loading={Boolean(loading)}>
      <MenuItems />
    </MoreMenu>
  ),
  props: [
    requiredProp("children", "ReactNode", "dsPropMoreMenuChildren"),
    prop("label", "string", "dsPropMoreMenuLabel"),
    booleanProp("showLabel", "dsPropMoreMenuShowLabel"),
    booleanProp("loading", "dsPropMoreMenuLoading"),
    { ...booleanProp("revealOnRowHover", "dsPropRowActionsReveal"), fixed: true },
    prop("onCloseAutoFocus", "(event: Event) => void", "dsPropMoreMenuFocus"),
  ],
  guidelines: [textGuideline("dsDocMoreMenuDo1", "dsDocMoreMenuDont1")],
  related: ["dropdown-menu", "row-actions", "icon-button"],
};

function StarDemo({ variant }: { variant?: "outline" }) {
  const { t } = useLocale();
  const [starred, setStarred] = useState(variant === "outline");
  return (
    <StarButton
      starred={starred}
      label={`${t("diaryFavourite")}: Ada Lovelace`}
      variant={variant}
      onToggle={() => setStarred((value) => !value)}
    />
  );
}

export const STAR_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocStarButtonPurpose",
  usage: "dsDocStarButtonUsage",
  accessibility: "dsDocStarButtonA11y",
  preview: (
    <Preview>
      <StarDemo />
      <StarDemo variant="outline" />
    </Preview>
  ),
  props: [
    requiredProp("starred", "boolean", "dsPropStarButtonStarred"),
    requiredProp("onToggle", "() => void", "dsPropStarButtonToggle"),
    requiredProp("label", "string", "dsPropStarButtonLabel"),
    prop("variant", "string", "dsPropStarButtonVariant", '"ghost"'),
  ],
  related: ["icon-button", "row-actions"],
};

const COPY_MESSAGES = {
  title: "designSystemSampleCopyCode",
  failure: "designSystemSampleCopyFailed",
} as const;
const STAND_CODE = "STAND-7F3KQ2M9";

function CopyDemo({ children }: { children?: React.ReactNode }) {
  const { t } = useLocale();
  return (
    <CopyValue value={STAND_CODE} label={t("designSystemSampleCopyCode")} messages={COPY_MESSAGES}>
      {children}
    </CopyValue>
  );
}

export const COPY_VALUE_DOC: ComponentDoc = {
  purpose: "dsDocCopyValuePurpose",
  usage: "dsDocCopyValueUsage",
  accessibility: "dsDocCopyValueA11y",
  preview: (
    <Preview>
      <CopyDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label="children">
        <CopyDemo>{"STAND-…Q2M9"}</CopyDemo>
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("value", "string", "dsPropCopyValueValue"),
    requiredProp("label", "string", "dsPropCopyValueLabel"),
    requiredProp("messages", "{ title, failure }", "dsPropCopyValueMessages"),
    prop("children", "ReactNode", "dsPropCopyValueChildren"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocCopyValueDo1", demo: <CopyDemo>{"STAND-…Q2M9"}</CopyDemo> },
      dont: { text: "dsDocCopyValueDont1", demo: <CopyDemo>{"STAND-7F3K…"}</CopyDemo> },
    },
  ],
  related: ["icon-button", "toast", "qr-code"],
};

function MeterDemo({ labelled = false }: { labelled?: boolean }) {
  const { t } = useLocale();
  const label = t("designSystemSampleCapacity");
  return (
    <div className="w-full max-w-xs space-y-2">
      <p className="flex justify-between gap-3 text-sm">
        <span>{label}</span>
        {!labelled && <span className="tabular-nums">{"64 / 100"}</span>}
      </p>
      <Meter share={0.64} label={labelled ? label : undefined} />
    </div>
  );
}

export const METER_DOC: ComponentDoc = {
  purpose: "dsDocMeterPurpose",
  usage: "dsDocMeterUsage",
  accessibility: "dsDocMeterA11y",
  preview: (
    <Preview className="block">
      <MeterDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label="label">
        <MeterDemo labelled />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("share", "number", "dsPropMeterShare"),
    prop("label", "string", "dsPropMeterLabel"),
  ],
  guidelines: [textGuideline("dsDocMeterDo1", "dsDocMeterDont1")],
  related: ["progress", "chart-panel"],
};

interface SampleItem extends SheetRow {
  item: string;
  units: number;
}

interface SampleItemDraft extends SheetDraft {
  item: string;
  units: number;
}

const SAMPLE_COMPANIES = [
  { id: 1, name: "Northwind" },
  { id: 2, name: "Contoso" },
];

function useSampleItems(): SampleItem[] {
  const { t } = useLocale();
  return [
    { id: 1, enterpriseId: 1, item: t("designSystemSampleStickers"), units: 500 },
    { id: 2, enterpriseId: 1, item: t("designSystemSampleShirts"), units: 120 },
    { id: 3, enterpriseId: 2, item: t("designSystemSampleNotebooks"), units: 200 },
  ];
}

type SheetDemoProps = { id: string; inlineEditing?: boolean; loading?: boolean; none?: boolean };

/**
 * Its rows start translated, so another language starts them again. The sheet turns into phone rows
 * below 768 px and this column is narrower, hence the zoom.
 */
function SponsorSheetDemo(props: SheetDemoProps) {
  const { language } = useLocale();
  return (
    <div className="md:[zoom:0.85]">
      <SheetExample key={language} {...props} />
    </div>
  );
}

function SheetExample({ id, inlineEditing = false, loading = false, none }: SheetDemoProps) {
  const { t } = useLocale();
  const samples = useSampleItems();
  const [rows, setRows] = useState<SampleItem[]>(none ? [] : samples);
  const change = (row: SampleItem, next: Partial<SampleItem>) =>
    setRows((current) => current.map((item) => (item.id === row.id ? { ...item, ...next } : item)));
  const unitsLabel = t("designSystemSampleUnits");
  const columns: SheetColumn<SampleItem, SampleItemDraft>[] = [
    {
      id: "item",
      label: t("name"),
      name: true,
      cell: (row) => row.item,
      detail: (row, { grid }) => (
        <InlineTextCell
          grid={grid}
          value={row.item}
          fieldLabel={t("name")}
          errorTitle={row.item}
          errorMessage={t("designSystemSampleSaveError")}
          onSave={async (item) => {
            if (!item.trim()) return false;
            change(row, { item: item.trim() });
            return true;
          }}
        />
      ),
      draft: ({ draft, patch, onKeyDown, autoFocusId }) => (
        <Input
          autoFocus
          id={autoFocusId}
          aria-label={t("name")}
          value={draft.item}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ item: event.target.value })}
        />
      ),
    },
    {
      id: "units",
      label: unitsLabel,
      width: "8rem",
      cell: (row) => <span className="tabular-nums">{row.units}</span>,
      detail: (row, { grid }) => (
        <InlineTextCell
          grid={grid}
          value={String(row.units)}
          fieldLabel={unitsLabel}
          errorTitle={row.item}
          errorMessage={t("designSystemSampleSaveError")}
          onSave={async (units) => {
            if (!(Number(units) > 0)) return false;
            change(row, { units: Number(units) });
            return true;
          }}
        />
      ),
      draft: ({ draft, patch, onKeyDown }) => (
        <Input
          type="number"
          min={1}
          aria-label={unitsLabel}
          value={draft.units}
          onKeyDown={onKeyDown}
          onChange={(event) => patch({ units: Number(event.target.value) })}
        />
      ),
    },
  ];
  return (
    <SponsorSheet
      id={id}
      columns={columns}
      companyLabel={t("designSystemSampleCompany")}
      companies={SAMPLE_COMPANIES}
      rows={rows}
      loading={loading}
      inlineEditing={inlineEditing}
      writable={() => true}
      rowName={(row) => row.item}
      searchLabel={t("search")}
      searchText={(value) => value.item}
      empty={{ art: "list", title: t("noResultsLabel") }}
      onMove={async (row, enterpriseId) => change(row, { enterpriseId })}
      moveErrorMessage={t("designSystemSampleSaveError")}
      rowActions={(row) => [
        {
          id: "delete",
          label: t("deleteAction"),
          icon: <TrashIcon aria-hidden="true" />,
          destructive: true,
          onSelect: () => {
            setRows((current) => current.filter((item) => item.id !== row.id));
            toast.success(t("designSystemSampleRemoved"), {
              action: { label: t("undo"), onClick: () => setRows(rows) },
            });
          },
        },
      ]}
      add={{
        label: t("addAction"),
        companies: SAMPLE_COMPANIES,
        empty: (enterpriseId) => ({ enterpriseId, item: "", units: 1 }),
        ready: (draft) => Boolean(draft.item.trim()) && draft.units > 0,
        dirty: (draft) => Boolean(draft.item.trim()),
        create: async (draft) =>
          setRows((current) => [
            ...current,
            { ...draft, item: draft.item.trim(), id: Math.max(0, ...current.map((r) => r.id)) + 1 },
          ]),
        errorMessage: t("designSystemSampleSaveError"),
        errorTitle: (draft) => draft.item,
      }}
    />
  );
}

export const SPONSOR_SHEET_DOC: ComponentDoc = {
  purpose: "dsDocSponsorSheetPurpose",
  usage: "dsDocSponsorSheetUsage",
  accessibility: "dsDocSponsorSheetA11y",
  preview: (
    <Preview className="block">
      <SponsorSheetDemo id="design-system-sheet" />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-2">
      <p className="type-meta">inlineEditing</p>
      <SponsorSheetDemo id="design-system-sheet-inline" inlineEditing />
    </Preview>
  ),
  states: (
    <Preview className="block space-y-8">
      <div className="space-y-2">
        <p className="type-meta">loading</p>
        <SponsorSheetDemo id="design-system-sheet-loading" loading none />
      </div>
      <div className="space-y-2">
        <p className="type-meta">empty</p>
        <SponsorSheetDemo id="design-system-sheet-empty" none />
      </div>
    </Preview>
  ),
  props: [
    requiredProp("id", "string", "dsPropSponsorSheetId"),
    requiredProp("columns", "SheetColumn[]", "dsPropSponsorSheetColumns"),
    prop(
      "columns[].detail",
      "(row, { writable, grid, inPanel }) => ReactNode",
      "dsPropSponsorSheetDetail",
    ),
    prop(
      "columns[].draft",
      "({ draft, patch, onKeyDown, autoFocusId }) => ReactNode",
      "dsPropSponsorSheetDraft",
    ),
    requiredProp("rows", "SheetRow[]", "dsPropSponsorSheetRows"),
    requiredProp("rowName", "(row) => string", "dsPropSponsorSheetRowName"),
    prop("rowActions", "(row) => RowAction[]", "dsPropSponsorSheetActions"),
    requiredProp("writable", "(row) => boolean", "dsPropSponsorSheetWritable"),
    requiredProp("companies", "SheetCompany[]", "dsPropSponsorSheetCompanies"),
    requiredProp("companyLabel", "string", "dsPropSponsorSheetCompanyLabel"),
    prop("companyId", "number", "dsPropSponsorSheetCompanyId"),
    prop("onMove", "(row, enterpriseId: number) => Promise<void>", "dsPropSponsorSheetMove"),
    prop("moveErrorMessage", "string", "dsPropSponsorSheetMoveError"),
    requiredProp("searchLabel", "string", "dsPropSponsorSheetSearchLabel"),
    requiredProp("searchText", "(value) => string", "dsPropSponsorSheetSearch"),
    prop("filters", "FilterDefinition[]", "dsPropSponsorSheetFilters"),
    prop("passes", "(value) => boolean", "dsPropSponsorSheetPasses"),
    prop("onClearFilters", "() => void", "dsPropSponsorSheetClear"),
    requiredProp("loading", "boolean", "dsPropSponsorSheetLoading"),
    requiredProp("empty", "{ art, title }", "dsPropSponsorSheetEmpty"),
    prop("failure", "ReactNode", "dsPropSponsorSheetFailure"),
    prop("notice", "ReactNode", "dsPropSponsorSheetNotice"),
    prop("add", "SheetAdd", "dsPropSponsorSheetAdd"),
    { ...booleanProp("inlineEditing", "dsPropSponsorSheetInline"), fixed: true },
    prop("recordHref", "(row, writable: boolean) => string | null", "dsPropSponsorSheetHref"),
    prop("actions", "ReactNode", "dsPropSponsorSheetToolbar"),
    prop("header", "(actions, create) => ReactNode", "dsPropSponsorSheetHeader"),
    prop("children", "ReactNode", "dsPropSponsorSheetChildren"),
  ],
  guidelines: [{ do: { text: "dsDocSponsorSheetDo1" }, dont: { text: "dsDocSponsorSheetDont1" } }],
  related: ["data-table", "table-add-row", "inline-text-cell", "list-toolbar", "filter-menu"],
};
