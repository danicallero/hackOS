"use client";

import { dateFormat } from "@hackos/shared/intl";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { ActionGroup } from "@/components/common/action-group";
import { BackLink } from "@/components/common/back-link";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { type Column, DataTable } from "@/components/common/data-table";
import { DisclosureButton, DisclosureRegion } from "@/components/common/disclosure-button";
import { InlineTextCell } from "@/components/common/editable-cells";
import { EmptyLine, EmptyState } from "@/components/common/empty-state";
import { FormActions } from "@/components/common/form-actions";
import { FieldRow, FormRowsVariant } from "@/components/common/form-rows";
import { InlineConfirm } from "@/components/common/inline-confirm";
import { InlineTextForm, inlineEditorTriggerId } from "@/components/common/inline-text-form";
import { type Kpi, KpiStrip } from "@/components/common/kpi-strip";
import {
  ListPreview,
  PREVIEW_INLINE,
  PREVIEWED_ROW,
  usePreviewRow,
} from "@/components/common/list-preview";
import { ListToolbar } from "@/components/common/list-toolbar";
import { Lane, LaneGrid, LaneSection, LiveBar } from "@/components/common/live-bar";
import { PageHeader } from "@/components/common/page-header";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { Property, PropertyList, TextProperty } from "@/components/common/property-list";
import { CountFacts, KeyFacts } from "@/components/common/record-layout";
import {
  AnnotatedSection,
  SettingsNav,
  SettingsSections,
} from "@/components/common/settings-layout";
import { SkeletonKpiStrip } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { TableAddRow } from "@/components/common/table-add-row";
import {
  DayHeading,
  TimeGrid,
  TimeGridRows,
  timeAxis,
  timeBlockClass,
  timeBlockTitleClass,
  timeWindows,
} from "@/components/common/time-grid";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import { Surface } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { HoverHint } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
import { type MessageKey, useLocale } from "@/lib/i18n";
import type { SaveState } from "@/lib/save-state";
import { matchesSearch } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { BUTTON_ANATOMY } from "./button-anatomy";
import { useDemoRows } from "./demo-rows";
import { Field } from "./doc-field";
import {
  booleanProp,
  Code,
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { PersonStatus, useCopyAndDelete, usePersonColumns } from "./people-demo";
import { RecordSpecimen } from "./record-specimens";
import { RequestHeader, RequestItem, RequestsDemo } from "./requests-demo";
import { ROW_HOVER_RULE } from "./row-hover-rule";
import {
  designSystemHref,
  SAMPLE_DOOR,
  SAMPLE_PEOPLE,
  SAMPLE_QUEUE,
  SAMPLE_REQUESTS,
  SAMPLE_ROLE_LABELS,
  type SamplePerson,
  type SampleQueueEntry,
  UNAVAILABLE,
} from "./samples";
import { WindowFrame } from "./window-frame";

const wait = () => new Promise((resolve) => setTimeout(resolve, 600));

/** The reference column is narrower than the page a table gets, so only phones and `phone` use rows. */
function usePeopleTable({ phone = false } = {}) {
  const { t } = useLocale();
  const narrow = useIsMobile() || phone;
  const columns = usePersonColumns();
  return {
    label: t("designSystemSamplePeople"),
    columns,
    getRowId: (person: SamplePerson) => person.id,
    rowName: (person: SamplePerson) => person.name,
    empty: { title: t("designSystemSampleEmpty"), art: "contacts" as const },
    renderMobileRow: narrow
      ? (person: SamplePerson) => (
          <PageRow
            href={designSystemHref("record")}
            title={person.name}
            subtitle={person.email}
            status={<PersonStatus confirmed={person.confirmed} />}
          />
        )
      : undefined,
  };
}

function PeopleTableDemo() {
  const { t } = useLocale();
  const table = usePeopleTable();
  const { rows, setRows, remove } = useDemoRows(SAMPLE_PEOPLE);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set<string>());
  const clear = () => setSelected(new Set());
  const rowActions = useCopyAndDelete(setRows, remove);
  return (
    <div className="space-y-4">
      <ListToolbar
        search={{ label: t("designSystemSampleSearch"), value: query, onValueChange: setQuery }}
        selection={{
          count: selected.size,
          onClear: clear,
          actions: (
            <Button
              variant="outline"
              onClick={() => {
                remove([...selected]);
                clear();
              }}
            >
              {t("remove")}
            </Button>
          ),
        }}
      />
      <DataTable
        {...table}
        data={rows.filter((person) => matchesSearch(`${person.name} ${person.email}`, query))}
        getRowHref={() => designSystemHref("record")}
        rowActions={rowActions}
        pageSize={5}
        selectable
        selectedIds={selected}
        onSelectionChange={setSelected}
        filteredEmpty={{ active: Boolean(query.trim()), onClear: () => setQuery("") }}
      />
    </div>
  );
}

function EditableTableDemo() {
  const { t } = useLocale();
  const { rows, setRows, remove, update } = useDemoRows(SAMPLE_PEOPLE.slice(0, 3));
  const grid = "ds-table-grid";
  const text = (id: "name" | "email", label: string): Column<SamplePerson> => ({
    id,
    header: label,
    editable: true,
    cell: (person) => (
      <InlineTextCell
        grid={grid}
        fieldLabel={label}
        value={person[id]}
        errorMessage={t("designSystemSampleSaveError")}
        onSave={async (next) => {
          update(person.id, { [id]: next });
          return true;
        }}
      />
    ),
  });
  return (
    <DataTable
      label={t("designSystemSamplePeople")}
      grid={grid}
      columns={[text("name", t("name")), text("email", t("email"))]}
      data={rows}
      getRowId={(person) => person.id}
      rowName={(person) => person.name}
      empty={{ title: t("designSystemSampleEmpty"), art: "contacts" }}
      rowActions={(person) => [
        {
          id: "remove",
          label: t("remove"),
          icon: <TrashIcon aria-hidden="true" />,
          destructive: true,
          onSelect: () => remove([person.id]),
        },
      ]}
      appendRow={
        <TableAddRow
          label={t("addAction")}
          colSpan={3}
          onClick={() =>
            setRows((current) => [
              ...current,
              { ...SAMPLE_PEOPLE[current.length % SAMPLE_PEOPLE.length], id: `new-${Date.now()}` },
            ])
          }
        />
      }
    />
  );
}

function TableStates() {
  const { t } = useLocale();
  const table = usePeopleTable();
  const [filtered, setFiltered] = useState(true);
  const [failed, setFailed] = useState(true);
  const [loading, setLoading] = useState(false);
  const people = SAMPLE_PEOPLE.slice(0, 2);
  const retry = async () => {
    setFailed(false);
    setLoading(true);
    await wait();
    setLoading(false);
  };
  const states = [
    { name: "loading", table: <DataTable {...table} data={[]} loading skeletonMeta /> },
    { name: "empty", table: <DataTable {...table} data={[]} /> },
    {
      name: "filteredEmpty",
      table: (
        <DataTable
          {...table}
          data={filtered ? [] : people}
          filteredEmpty={{ active: filtered, onClear: () => setFiltered(false) }}
        />
      ),
    },
    {
      name: "error",
      table: (
        <DataTable
          {...table}
          data={failed || loading ? [] : people}
          loading={loading}
          skeletonMeta
          error={
            failed
              ? { title: t("couldNotLoadDirectory"), cause: UNAVAILABLE, onRetry: retry }
              : undefined
          }
        />
      ),
    },
  ];
  return (
    <div className="space-y-8">
      {states.map((state) => (
        <div key={state.name} className="min-w-0 space-y-2">
          <p className="type-meta">{state.name}</p>
          {state.table}
        </div>
      ))}
    </div>
  );
}

function TablePlayground({ values }: { values: PlaygroundValues }) {
  const table = usePeopleTable();
  const [selected, setSelected] = useState(() => new Set<string>());
  return (
    <div className="w-full min-w-0">
      <DataTable
        {...table}
        data={SAMPLE_PEOPLE.filter((person) => person.role === "Participant")}
        loading={values.loading === true}
        hideConstantColumns={values.hideConstantColumns === true}
        selectable={values.selectable === true}
        pageSize={Number(values.pageSize)}
        selectedIds={selected}
        onSelectionChange={setSelected}
      />
    </div>
  );
}

function RemoveInMenu({ exposed = false }: { exposed?: boolean }) {
  const { t } = useLocale();
  const { rows, remove } = useDemoRows(SAMPLE_PEOPLE.slice(0, 2));
  return (
    <DataTable
      label={t("designSystemSamplePeople")}
      columns={[{ id: "name", header: t("name"), cell: (person) => person.name }]}
      data={rows}
      getRowId={(person) => person.id}
      rowName={(person) => person.name}
      empty={{ title: t("designSystemSampleEmpty"), art: "contacts" }}
      rowControl={
        exposed
          ? {
              width: "w-28",
              cell: (person) => (
                <Button variant="destructive" onClick={() => remove([person.id])}>
                  {t("remove")}
                </Button>
              ),
            }
          : undefined
      }
      rowActions={
        exposed
          ? undefined
          : (person) => [
              {
                id: "remove",
                label: t("remove"),
                icon: <TrashIcon aria-hidden="true" />,
                destructive: true,
                onSelect: () => remove([person.id]),
              },
            ]
      }
    />
  );
}

/** Narrow enough to cut its long texts. */
function CutTable({ linkOnly = false }: { linkOnly?: boolean }) {
  const { t } = useLocale();
  const href = designSystemHref("record");
  return (
    <div className="w-full max-w-64">
      <DataTable
        label={t("designSystemSampleRequests")}
        tableClassName="min-w-0"
        columns={[
          {
            id: "title",
            header: t("name"),
            width: "w-1/2",
            className: "truncate",
            cell: (request) =>
              linkOnly ? (
                <Link href={href} className="underline">
                  {request.title}
                </Link>
              ) : (
                <span className="block truncate">{request.title}</span>
              ),
          },
          {
            id: "body",
            header: t("notesLabel"),
            width: "w-1/2",
            className: "truncate",
            cell: (request) => <span className="block truncate">{request.body}</span>,
          },
        ]}
        data={SAMPLE_REQUESTS.slice(0, 2)}
        getRowId={(request) => request.id}
        getRowHref={linkOnly ? undefined : () => href}
        empty={{ title: t("designSystemSampleEmpty"), art: "inbox" }}
      />
    </div>
  );
}

export const DATA_TABLE_DOC: ComponentDoc = {
  purpose: "dsDocDataTablePurpose",
  usage: "dsDocDataTableUsage",
  accessibility: "dsDocDataTableA11y",
  playground: (values) => <TablePlayground values={values} />,
  preview: (
    <Preview className="block">
      <PeopleTableDemo />
    </Preview>
  ),
  variantNotes: [
    { label: "sortValue", text: "dsDocDataTableSort" },
    { label: "renderMobileRow", text: "dsDocDataTablePhone" },
    { label: "grid, appendRow", text: "dsDocDataTableGrid" },
    { label: "selectable", text: "dsDocDataTableSelected" },
  ],
  variants: (
    <Preview className="block space-y-8">
      <div className="max-w-sm space-y-2">
        <p className="type-meta">renderMobileRow</p>
        <PhoneTable />
      </div>
      <div className="min-w-0 space-y-2">
        <p className="type-meta">grid, appendRow</p>
        <EditableTableDemo />
      </div>
    </Preview>
  ),
  states: (
    <Preview className="block">
      <TableStates />
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropDataTableLabel"),
    requiredProp("columns", "Column<T>[]", "dsPropDataTableColumns"),
    prop("columns[].sortValue", "(row: T) => string | number", "dsPropDataTableSortValue"),
    prop("columns[].attribute", "(row: T) => unknown", "dsPropDataTableAttribute"),
    prop("columns[].align", '"left" | "right" | "center"', "dsPropDataTableAlign", '"left"'),
    prop("columns[].width", "string", "dsPropDataTableWidth"),
    prop("columns[].footer", "ReactNode", "dsPropDataTableFooter"),
    {
      name: "columns[].editable",
      type: "boolean",
      fixed: true,
      description: "dsPropDataTableEditable",
    },
    requiredProp("data", "T[]", "dsPropDataTableData"),
    requiredProp("getRowId", "(row: T) => string", "dsPropDataTableRowId"),
    requiredProp("empty", "{ title, description?, action?, art }", "dsPropDataTableEmpty"),
    prop("filteredEmpty", "{ active, onClear, title? }", "dsPropDataTableFiltered"),
    prop("error", "{ title, cause?, onRetry? }", "dsPropDataTableError"),
    booleanProp("loading", "dsPropDataTableLoading"),
    { ...booleanProp("skeletonMeta", "dsPropDataTableSkeletonMeta"), fixed: true },
    prop("getRowHref", "(row: T) => string | null", "dsPropDataTableHref"),
    prop("onRowClick", "(row: T) => void", "dsPropDataTableClick"),
    prop("rowActions", "(row: T) => RowAction[]", "dsPropDataTableActions"),
    prop("rowName", "(row: T) => string", "dsPropDataTableRowName"),
    prop("rowControl", "{ width, cell }", "dsPropDataTableControl"),
    prop("renderMobileRow", "(row: T) => ReactNode", "dsPropDataTableMobile"),
    booleanProp("hideConstantColumns", "dsPropDataTableConstant"),
    booleanProp("selectable", "dsPropDataTableSelectable"),
    prop("selectedIds", "Set<string>", "dsPropDataTableSelected"),
    prop("onSelectionChange", "(ids: Set<string>) => void", "dsPropDataTableSelection"),
    prop("selectionMenu", "ReactNode", "dsPropDataTableSelectionMenu"),
    {
      name: "pageSize",
      type: "number",
      values: ["3", "10"],
      description: "dsPropDataTablePageSize",
    },
    prop("pageSizeOptions", "readonly number[]", "dsPropDataTablePageOptions"),
    prop("stateKey", "string", "dsPropDataTableStateKey"),
    prop("sort", "readonly SortKey[]", "dsPropDataTableServerSort"),
    prop("onSortChange", "(sort: SortKey[]) => void", "dsPropDataTableSortChange"),
    prop("grid", "string", "dsPropDataTableGrid"),
    prop("appendRow", "ReactNode", "dsPropDataTableAppend"),
    prop("renderRow", "(row, props, cells) => ReactNode", "dsPropDataTableRenderRow"),
    prop("className", "string", "dsPropClassName"),
    prop("tableClassName", "string", "dsPropDataTableTableClass"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocDataTableDo1",
        demo: (
          <div className="w-full">
            <RemoveInMenu />
          </div>
        ),
      },
      dont: {
        text: "dsDocDataTableDont1",
        demo: (
          <div className="w-full">
            <RemoveInMenu exposed />
          </div>
        ),
      },
    },
    {
      rule: "dsRuleTableOpen",
      why: "dsRuleTableOpenWhy",
      do: { text: "dsRuleTableOpenDo", demo: <CutTable /> },
      dont: { text: "dsRuleTableOpenDont", demo: <CutTable linkOnly /> },
    },
    {
      rule: "dsRuleTableNoBox",
      why: "dsRuleTableNoBoxWhy",
      do: { text: "dsRuleTableNoBoxDo", demo: <CutTable /> },
      dont: {
        text: "dsRuleTableNoBoxDont",
        demo: (
          <Surface className="w-full">
            <CutTable />
          </Surface>
        ),
      },
    },
  ],
  related: [
    "row-actions",
    "mobile-row",
    "list-toolbar",
    "table-add-row",
    "inline-text-cell",
    "page-row",
    "split-view",
    "editable-row-actions",
    "sponsor-sheet",
    "kpi-strip",
  ],
};

function PhoneTable() {
  const table = usePeopleTable({ phone: true });
  return <DataTable {...table} data={SAMPLE_PEOPLE.slice(0, 3)} />;
}

function KpiDemo() {
  const { t } = useLocale();
  return (
    <KpiStrip
      className="w-full"
      label={t("designSystemSampleOverview")}
      items={[
        {
          id: "submitted",
          label: t("designSystemSampleSubmitted"),
          value: 534,
          href: designSystemHref("index"),
        },
        { id: "confirmed", label: t("confirmed"), value: 312, meter: 312 / 500 },
        { id: "projects", label: t("projects"), value: 64, context: "+8" },
        { id: "accredited", label: t("accredited"), value: null },
      ]}
    />
  );
}

function KpiFigure(figure: Partial<Kpi>) {
  const { t } = useLocale();
  return (
    <KpiStrip
      className="w-full"
      label={t("designSystemSampleOverview")}
      items={[{ id: "accredited", label: t("accredited"), value: 312, ...figure }]}
    />
  );
}

function KpiMeter() {
  const { t } = useLocale();
  return <KpiFigure label={t("confirmed")} meter={312 / 500} />;
}

function KpiLink() {
  const { t } = useLocale();
  return (
    <KpiFigure
      label={t("designSystemSampleSubmitted")}
      value={534}
      href={designSystemHref("index")}
    />
  );
}

function KpiContext() {
  const { t } = useLocale();
  return <KpiFigure label={t("projects")} value={64} context={t("dsSampleKpiContext")} />;
}

export const KPI_STRIP_DOC: ComponentDoc = {
  purpose: "dsDocKpiStripPurpose",
  usage: "dsDocKpiStripUsage",
  accessibility: "dsDocKpiStripA11y",
  preview: (
    <Preview>
      <KpiDemo />
    </Preview>
  ),
  playground: (values) => (
    <KpiFigure
      label={String(values["items[].label"])}
      context={String(values["items[].context"])}
    />
  ),
  variantNotes: [
    {
      label: "context",
      title: "dsVariantKpiContext",
      text: "dsVariantKpiContextText",
      demo: <KpiContext />,
    },
    {
      label: "meter",
      title: "dsVariantKpiMeter",
      text: "dsVariantKpiMeterText",
      demo: <KpiMeter />,
    },
    {
      label: "href",
      title: "dsVariantKpiLink",
      text: "dsVariantKpiLinkText",
      demo: <KpiLink />,
    },
  ],
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="SkeletonKpiStrip">
        <div className="w-full">
          <SkeletonKpiStrip />
        </div>
      </MatrixRow>
      <MatrixRow label={"value={null}"}>
        <KpiFigure value={null} />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("items", "Kpi[]", "dsPropKpiStripItems"),
    { name: "items[].id", type: "string", required: true, description: "dsPropKpiStripId" },
    {
      name: "items[].label",
      type: "string",
      required: true,
      description: "dsPropKpiStripItemLabel",
      sample: "designSystemSampleSubmitted",
    },
    {
      name: "items[].value",
      type: "ReactNode | null",
      required: true,
      description: "dsPropKpiStripValue",
    },
    {
      ...prop("items[].context", "ReactNode", "dsPropKpiStripContext"),
      sample: "dsSampleKpiContext",
    },
    prop("items[].meter", "number", "dsPropKpiStripMeter"),
    prop("items[].href", "string", "dsPropKpiStripHref"),
    requiredProp("label", "string", "dsPropKpiStripLabel"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleKpiNoData",
      why: "dsRuleKpiNoDataWhy",
      do: { text: "dsDocKpiStripDo1", demo: <KpiFigure value={null} /> },
      dont: { text: "dsDocKpiStripDont1", demo: <KpiFigure value={0} /> },
    },
    {
      rule: "dsRuleKpiSameWords",
      why: "dsRuleKpiSameWordsWhy",
      do: { text: "dsRuleKpiSameWordsDo" },
      dont: { text: "dsRuleKpiSameWordsDont" },
    },
  ],
  related: ["chart-panel", "figure-list", "data-table", "meter"],
};

function PageRowDemo() {
  const { t } = useLocale();
  const { rows, remove } = useDemoRows(SAMPLE_PEOPLE.slice(0, 3));
  return (
    <div className="w-full max-w-xl">
      <RowList>
        {rows.map((person) => (
          <PageRow
            key={person.id}
            href={designSystemHref("record")}
            leading={
              <UserAvatar
                name={person.name}
                userId={person.id}
                image={null}
                decorative
                className="size-9"
              />
            }
            title={person.name}
            subtitle={t(SAMPLE_ROLE_LABELS[person.role])}
            actions={
              <Button variant="outline" onClick={() => remove([person.id])}>
                {t("remove")}
              </Button>
            }
          />
        ))}
      </RowList>
    </div>
  );
}

function PageRowVariants() {
  const { t } = useLocale();
  const [open, setOpen] = useState(true);
  return (
    <div className="space-y-4">
      <MatrixRow label="href, status">
        <div className="min-w-0 flex-1 border-y">
          <PageRow
            href={designSystemHref("record")}
            title="Open Campus"
            subtitle="Ada Lovelace, Grace Hopper"
            status={<PersonStatus confirmed={false} />}
          />
        </div>
      </MatrixRow>
      <MatrixRow label="href={null}">
        <div className="min-w-0 flex-1 border-y">
          <PageRow href={null} title="LocalLens" trailing="12" />
        </div>
      </MatrixRow>
      <MatrixRow label="actions">
        <div className="min-w-0 flex-1 border-y">
          <PageRow
            href={null}
            title={t("designSystemSampleRoom")}
            actions={
              <Switch
                aria-label={t("designSystemSampleRoom")}
                checked={open}
                onCheckedChange={setOpen}
              />
            }
          />
        </div>
      </MatrixRow>
      <MatrixRow label="live">
        <div className="min-w-0 flex-1 border-y">
          <PageRow href={null} live title="GreenRoutes" subtitle={t("presentingNow")} />
        </div>
      </MatrixRow>
      <MatrixRow label="compact">
        <div className="min-w-0 flex-1 border-y">
          <PageRow href={null} compact title="AquaSense" />
        </div>
      </MatrixRow>
    </div>
  );
}

function PageRowGuideline({ linked }: { linked: boolean }) {
  const { t } = useLocale();
  const href = designSystemHref("record");
  return (
    <div className="min-w-0 flex-1 border-y">
      <PageRow
        href={linked ? href : null}
        title="Open Campus"
        actions={
          linked ? undefined : (
            <LinkButton variant="outline" href={href}>
              {t("open")}
            </LinkButton>
          )
        }
      />
    </div>
  );
}

function PageRowStatusGuideline({ apart }: { apart: boolean }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(true);
  const status = <PersonStatus confirmed={false} />;
  return (
    <div className="min-w-0 flex-1 border-y">
      <PageRow
        href={null}
        title="Ada Lovelace"
        status={apart ? status : undefined}
        actions={
          <>
            {!apart && status}
            <Switch aria-label={t("open")} checked={open} onCheckedChange={setOpen} />
          </>
        }
      />
    </div>
  );
}

export const PAGE_ROW_DOC: ComponentDoc = {
  purpose: "dsDocPageRowPurpose",
  usage: "dsDocPageRowUsage",
  accessibility: "dsDocPageRowA11y",
  playground: ({ title, subtitle, live, compact }) => (
    <div className="w-full max-w-md">
      <PageRow
        href={designSystemHref("record")}
        title={String(title)}
        subtitle={String(subtitle)}
        live={live === true}
        compact={compact === true}
      />
    </div>
  ),
  preview: (
    <Preview>
      <PageRowDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <PageRowVariants />
    </Preview>
  ),
  props: [
    requiredProp("href", "string | null", "dsPropPageRowHref"),
    { ...requiredProp("title", "string", "dsPropPageRowTitle"), sample: "designSystemSampleRoom" },
    {
      name: "subtitle",
      type: "string | null",
      sample: "presentingNow",
      description: "dsPropPageRowSubtitle",
    },
    prop("leading", "ReactNode", "dsPropPageRowLeading"),
    prop("status", "ReactNode", "dsPropPageRowStatus"),
    prop("trailing", "ReactNode", "dsPropPageRowTrailing"),
    prop("actions", "ReactNode", "dsPropPageRowActions"),
    booleanProp("live", "dsPropPageRowLive"),
    booleanProp("compact", "dsPropPageRowCompact"),
    requiredProp("RowList children", "ReactNode", "dsPropPageRowList"),
  ],
  guidelines: [
    ROW_HOVER_RULE,
    {
      do: { text: "dsDocPageRowDo1", demo: <PageRowGuideline linked /> },
      dont: { text: "dsDocPageRowDont1", demo: <PageRowGuideline linked={false} /> },
    },
    {
      do: { text: "dsDocPageRowDo2", demo: <PageRowStatusGuideline apart /> },
      dont: { text: "dsDocPageRowDont2", demo: <PageRowStatusGuideline apart={false} /> },
    },
    {
      rule: "dsRuleAppPress",
      why: "dsRuleAppPressWhy",
      do: { text: "dsRuleAppPressDo" },
      dont: { text: "dsRuleAppPressDont" },
    },
  ],
  related: ["page-section", "limited-section", "data-table", "mobile-row", "sortable-item"],
};

function FactsVariants() {
  const { t } = useLocale();
  const person = SAMPLE_PEOPLE[1];
  return (
    <div className="space-y-4">
      <MatrixRow label="KeyFacts">
        <KeyFacts>
          <span key="email">{person.email}</span>
          <span key="role">{t(SAMPLE_ROLE_LABELS[person.role])}</span>
        </KeyFacts>
      </MatrixRow>
      <MatrixRow label="CountFacts">
        <CountFacts
          items={[
            { label: t("projects"), count: 2 },
            { label: t("activity"), count: 14 },
          ]}
        />
      </MatrixRow>
    </div>
  );
}

function FactsGuideline({ joined }: { joined: boolean }) {
  const { t } = useLocale();
  const { email, role } = SAMPLE_PEOPLE[1];
  const label = t(SAMPLE_ROLE_LABELS[role]);
  return joined ? (
    <span className="type-meta">{`${email} | ${label}`}</span>
  ) : (
    <KeyFacts>
      <span key="email">{email}</span>
      <span key="role">{label}</span>
    </KeyFacts>
  );
}

function RecordFieldsGuideline({ complete }: { complete: boolean }) {
  const { t, language } = useLocale();
  const [person, setPerson] = useState(SAMPLE_PEOPLE[1]);
  return (
    <div className="w-full space-y-3">
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={person.name}
        meta={
          <KeyFacts>
            <span key="email">{person.email}</span>
          </KeyFacts>
        }
      />
      <PropertyList title={t("propertiesTitle")} fold={false}>
        {complete && (
          <TextProperty
            label={t("name")}
            value={person.name}
            required
            onSave={async (name) => setPerson({ ...person, name: name ?? person.name })}
          />
        )}
        {complete && (
          <TextProperty
            label={t("email")}
            value={person.email}
            required
            onSave={async (email) => setPerson({ ...person, email: email ?? person.email })}
          />
        )}
        <Property label={t("designSystemSampleJoined")}>
          {dateFormat(language, { dateStyle: "medium" }).format(new Date(person.joined))}
        </Property>
      </PropertyList>
    </div>
  );
}

function CenteredRecordGuideline({ centered }: { centered: boolean }) {
  const { t } = useLocale();
  const person = SAMPLE_PEOPLE[1];
  return (
    <div className="w-full space-y-3">
      <p className="text-center type-subheading">{person.name}</p>
      <div className={cn("w-3/5", centered && "mx-auto")}>
        <PageSection title={t("projects")}>
          <RowList>
            <PageRow href={null} title="Open Campus" />
          </RowList>
        </PageSection>
      </div>
    </div>
  );
}

export const RECORD_LAYOUT_DOC: ComponentDoc = {
  purpose: "dsDocRecordLayoutPurpose",
  usage: "dsDocRecordLayoutUsage",
  accessibility: "dsDocRecordLayoutA11y",
  preview: (
    <Preview className="block">
      <RecordSpecimen />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <FactsVariants />
    </Preview>
  ),
  props: [
    requiredProp("header", "ReactNode", "dsPropRecordLayoutHeader"),
    prop("views", "ReactNode", "dsPropRecordLayoutViews"),
    prop("aside", "ReactNode", "dsPropRecordLayoutAside"),
    requiredProp("children", "ReactNode", "dsPropRecordLayoutChildren"),
    booleanProp("wide", "dsPropRecordLayoutWide"),
    booleanProp("centered", "dsPropRecordLayoutCentered"),
    prop("backdrop", "{ color?, ambient? }", "dsPropRecordLayoutBackdrop"),
    requiredProp("KeyFacts children", "ReactNode", "dsPropRecordLayoutFacts"),
    prop("KeyFacts className", "string", "dsPropClassName"),
    requiredProp("CountFacts items", "{ label, count }[]", "dsPropRecordLayoutCounts"),
  ],
  guidelines: [
    {
      do: { text: "dsDocRecordLayoutDo1", demo: <FactsGuideline joined={false} /> },
      dont: { text: "dsDocRecordLayoutDont1", demo: <FactsGuideline joined /> },
    },
    {
      do: { text: "dsDocRecordLayoutDo2", demo: <RecordFieldsGuideline complete /> },
      dont: { text: "dsDocRecordLayoutDont2", demo: <RecordFieldsGuideline complete={false} /> },
    },
    {
      do: { text: "dsDocRecordLayoutDo3", demo: <CenteredRecordGuideline centered /> },
      dont: { text: "dsDocRecordLayoutDont3", demo: <CenteredRecordGuideline centered={false} /> },
    },
  ],
  related: [
    "page-header",
    "property-list",
    "underline-nav",
    "page-section",
    "back-link",
    "split-view",
    "page-layout",
  ],
};

function SplitViewDemo() {
  const { t } = useLocale();
  const { rows, remove } = useDemoRows(SAMPLE_REQUESTS);
  return (
    <RequestsDemo
      storageKey="design-system-split-view"
      source={rows}
      status={(request) =>
        request.minutesAgo < 10 && (
          <StatusBadge tone="info">{t("designSystemSampleNew")}</StatusBadge>
        )
      }
      actions={(request) => <Button onClick={() => remove([request.id])}>{t("remove")}</Button>}
    />
  );
}

const [REQUEST] = SAMPLE_REQUESTS;

function RequestRow({ whole = false }: { whole?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-sm">
      <RequestItem
        request={REQUEST}
        status={<StatusBadge tone="info">{t("designSystemSampleNew")}</StatusBadge>}
        meta={whole ? `${REQUEST.author}. ${REQUEST.body}` : undefined}
      />
    </div>
  );
}

function RequestTop() {
  const { t } = useLocale();
  return (
    <div className="w-full">
      <RequestHeader
        request={REQUEST}
        actions={<Button>{t("designSystemSampleResolve")}</Button>}
      />
    </div>
  );
}

function EmptyRequests() {
  return (
    <div className="w-full">
      <RequestsDemo
        storageKey="design-system-split-view"
        source={[]}
        status={() => null}
        actions={() => null}
      />
    </div>
  );
}

function Address({ item }: { item?: string }) {
  return (
    <p className="w-full rounded-control border bg-muted/50 px-(--inset-compact) py-2">
      <Code>{`/help-desk${item ? `?item=${item}` : ""}`}</Code>
    </p>
  );
}

export const SPLIT_VIEW_DOC: ComponentDoc = {
  purpose: "dsDocSplitViewPurpose",
  usage: "dsDocSplitViewUsage",
  accessibility: "dsDocSplitViewA11y",
  preview: (
    <Preview className="block">
      <SplitViewDemo />
    </Preview>
  ),
  variantNotes: [
    {
      label: "SplitViewItem",
      title: "dsVariantSplitItem",
      text: "dsVariantSplitItemText",
      demo: <RequestRow />,
    },
    {
      label: "SplitViewHeader",
      title: "dsVariantSplitHeader",
      text: "dsVariantSplitHeaderText",
      demo: <RequestTop />,
    },
  ],
  states: (
    <Preview>
      <EmptyRequests />
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropSplitViewLabel"),
    requiredProp("items", "readonly T[]", "dsPropSplitViewItems"),
    requiredProp("getKey", "(item: T) => string", "dsPropSplitViewKey"),
    requiredProp(
      "renderItem",
      "(item: T, selected: boolean) => ReactNode",
      "dsPropSplitViewRenderItem",
    ),
    requiredProp("renderDetail", "(item: T) => ReactNode", "dsPropSplitViewRenderDetail"),
    requiredProp("selectedKey", "string | null", "dsPropSplitViewSelected"),
    requiredProp("onSelectedKeyChange", "(key: string | null) => void", "dsPropSplitViewChange"),
    prop("toolbar", "ReactNode", "dsPropSplitViewToolbar"),
    prop("ruled", "boolean", "dsPropSplitViewRuled", "true"),
    requiredProp("empty", "ReactNode", "dsPropSplitViewEmpty"),
    requiredProp("storageKey", "string", "dsPropSplitViewStorage"),
    requiredProp("SplitViewItem title", "ReactNode", "dsPropSplitViewItemTitle"),
    prop("SplitViewItem status", "ReactNode", "dsPropSplitViewItemStatus"),
    prop("SplitViewItem meta", "ReactNode", "dsPropSplitViewItemMeta"),
    prop("SplitViewItem time", "ReactNode", "dsPropSplitViewItemTime"),
    requiredProp("SplitViewHeader title", "ReactNode", "dsPropSplitViewHeaderTitle"),
    prop("SplitViewHeader facts", "ReactNode", "dsPropSplitViewHeaderFacts"),
    prop("SplitViewHeader actions", "ReactNode", "dsPropSplitViewHeaderActions"),
    prop("SplitViewHeader headingLevel", "2 | 3", "dsPropHeadingLevel", "2"),
  ],
  guidelines: [
    {
      rule: "dsRuleSplitAddress",
      why: "dsRuleSplitAddressWhy",
      do: { text: "dsDocSplitViewDo1", demo: <Address item={REQUEST.id} /> },
      dont: { text: "dsDocSplitViewDont1", demo: <Address /> },
    },
    {
      rule: "dsRuleSplitItem",
      why: "dsRuleSplitItemWhy",
      do: { text: "dsRuleSplitItemDo", demo: <RequestRow /> },
      dont: { text: "dsRuleSplitItemDont", demo: <RequestRow whole /> },
    },
  ],
  related: ["data-table", "list-toolbar", "record-layout", "empty-state"],
};

function PreviewPersonRow({ person }: { person: SamplePerson }) {
  const { t } = useLocale();
  const preview = usePreviewRow(person.id);
  return (
    <li {...preview} className={cn("list-row", PREVIEWED_ROW)}>
      <Link
        href={designSystemHref("record")}
        className="row-target flex min-h-10 flex-col justify-center py-2"
      >
        <span className="type-label">{person.name}</span>
        <span className={cn("type-meta", PREVIEW_INLINE)}>
          {t(SAMPLE_ROLE_LABELS[person.role])}
        </span>
      </Link>
    </li>
  );
}

function ListPreviewDemo() {
  const { t } = useLocale();
  const people = SAMPLE_PEOPLE.slice(0, 4);
  return (
    <ListPreview
      label={t("designSystemSamplePeople")}
      items={people}
      getKey={(person) => person.id}
      header={t("name")}
      title={(person) => person.name}
      renderPreview={(person) => (
        <PropertyList title={person.name} fold={false}>
          <Property label={t("email")}>{person.email}</Property>
          <Property label={t("colRole")}>{t(SAMPLE_ROLE_LABELS[person.role])}</Property>
        </PropertyList>
      )}
    >
      <ul className="divide-border divide-y">
        {people.map((person) => (
          <PreviewPersonRow key={person.id} person={person} />
        ))}
      </ul>
    </ListPreview>
  );
}

export const LIST_PREVIEW_DOC: ComponentDoc = {
  purpose: "dsDocListPreviewPurpose",
  usage: "dsDocListPreviewUsage",
  accessibility: "dsDocListPreviewA11y",
  preview: (
    <Preview className="block">
      <ListPreviewDemo />
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropListPreviewLabel"),
    requiredProp("items", "readonly T[]", "dsPropListPreviewItems"),
    requiredProp("getKey", "(item: T) => string", "dsPropListPreviewKey"),
    requiredProp("header", "ReactNode", "dsPropListPreviewHeader"),
    requiredProp("title", "(item: T) => ReactNode", "dsPropListPreviewTitle"),
    requiredProp("renderPreview", "(item: T) => ReactNode", "dsPropListPreviewRender"),
    requiredProp("children", "ReactNode", "dsPropListPreviewChildren"),
  ],
  related: ["split-view", "page-row", "record-layout", "property-list"],
};

function LiveConsoleDemo() {
  const { t } = useLocale();
  const [paused, setPaused] = useState(false);
  const [door, setDoor] = useState<SampleQueueEntry[]>(SAMPLE_DOOR);
  const [queue, setQueue] = useState<SampleQueueEntry[]>(SAMPLE_QUEUE);
  const [evaluated, setEvaluated] = useState(0);
  const move = (entry: SampleQueueEntry) => {
    setQueue((current) => current.filter((item) => item.id !== entry.id));
    setDoor((current) => [...current, entry]);
  };
  const finish = (entry: SampleQueueEntry) => {
    setDoor((current) => current.filter((item) => item.id !== entry.id));
    setEvaluated((count) => count + 1);
  };
  const rows = (entries: SampleQueueEntry[], label: string, act: typeof move) => (
    <RowList>
      {entries.map((entry) => (
        <PageRow
          key={entry.id}
          href={null}
          title={entry.project}
          subtitle={entry.team}
          actions={
            <Button variant="outline" disabled={paused} onClick={() => act(entry)}>
              {label}
            </Button>
          }
        />
      ))}
    </RowList>
  );
  return (
    <div>
      <LiveBar
        scope={<span className="type-row-title">{t("designSystemSampleRoom")}</span>}
        connected
        action={
          <Button variant={paused ? "default" : "outline"} onClick={() => setPaused(!paused)}>
            {t(paused ? "resume" : "pause")}
          </Button>
        }
      >
        <CountFacts items={[{ label: t("designSystemSampleEvaluated"), count: evaluated }]} />
      </LiveBar>
      <Lane className="pt-6">
        <LaneSection headingLevel={4} title={t("designSystemSampleAtDoor")} count={door.length}>
          {door.length === 0 && (
            <EmptyState art="queueGoToDoor" title={t("designSystemSampleDoorEmpty")} />
          )}
          {rows(door, t("designSystemSampleFinish"), finish)}
        </LaneSection>
        <LaneSection headingLevel={4} title={t("judgingQueue")} count={queue.length}>
          {queue.length === 0 && (
            <EmptyState art="contacts" title={t("designSystemSampleQueueEmpty")} />
          )}
          {rows(queue, t("call"), move)}
        </LaneSection>
      </Lane>
    </div>
  );
}

function LiveBarSample({
  connected,
  hasConnected = true,
}: {
  connected?: boolean;
  hasConnected?: boolean;
}) {
  const { t } = useLocale();
  return (
    <LiveBar
      className="static w-full"
      scope={<span className="type-row-title">{t("designSystemSampleRoom")}</span>}
      connected={connected}
      hasConnected={hasConnected}
    />
  );
}

/** H29 */
function QueueNumbersSample({ firstWaiting }: { firstWaiting: number }) {
  const { t } = useLocale();
  const lane = (title: string, entries: readonly SampleQueueEntry[], first: number) => (
    <LaneSection headingLevel={4} title={title} count={entries.length}>
      <RowList>
        {entries.map((entry, index) => (
          <PageRow
            key={entry.id}
            href={null}
            leading={<span className="tabular-nums text-muted-foreground">{first + index}</span>}
            title={entry.project}
          />
        ))}
      </RowList>
    </LaneSection>
  );
  return (
    <Lane className="w-full">
      {lane(t("designSystemSampleAtDoor"), SAMPLE_DOOR, 1)}
      {lane(t("judgingQueue"), SAMPLE_QUEUE, firstWaiting)}
    </Lane>
  );
}

/** H29 */
function RoomLanesSample({ loose = false }: { loose?: boolean }) {
  const { t } = useLocale();
  const lanes = [SAMPLE_DOOR, []].map((door, index) => (
    <section key={door.length} aria-label={`${t("designSystemSampleRoom")} ${index + 1}`}>
      <LaneSection headingLevel={4} title={t("designSystemSampleAtDoor")} count={door.length}>
        {door.length === 0 ? (
          <EmptyLine className="py-4">{t("designSystemSampleDoorEmpty")}</EmptyLine>
        ) : (
          <RowList>
            {door.map((entry) => (
              <PageRow key={entry.id} href={null} title={entry.project} />
            ))}
          </RowList>
        )}
      </LaneSection>
      <LaneSection headingLevel={4} title={t("judgingQueue")} count={1}>
        <RowList>
          <PageRow href={null} title={SAMPLE_QUEUE[index].project} />
        </RowList>
      </LaneSection>
    </section>
  ));
  return loose ? (
    <div className="grid w-full grid-cols-2 items-start gap-x-(--column-gap) *:min-w-0 *:space-y-(--space-within-section)">
      {lanes}
    </div>
  ) : (
    <LaneGrid className="w-full grid-cols-2">{lanes}</LaneGrid>
  );
}

export const LIVE_BAR_DOC: ComponentDoc = {
  purpose: "dsDocLiveBarPurpose",
  usage: "dsDocLiveBarUsage",
  accessibility: "dsDocLiveBarA11y",
  playground: ({ connected, hasConnected }) => (
    <LiveBarSample connected={connected === true} hasConnected={hasConnected === true} />
  ),
  preview: (
    <Preview className="block">
      <LiveConsoleDemo />
    </Preview>
  ),
  props: [
    prop("scope", "ReactNode", "dsPropLiveBarScope"),
    prop("connected", "boolean", "dsPropLiveBarConnected"),
    prop("hasConnected", "boolean", "dsPropLiveBarHasConnected", "true"),
    prop("children", "ReactNode", "dsPropLiveBarChildren"),
    prop("action", "ReactNode", "dsPropLiveBarAction"),
    prop("className", "string", "dsPropClassName"),
    prop("Lane children", "ReactNode", "dsPropLiveBarLane"),
    requiredProp("LaneGrid children", "ReactNode", "dsPropLiveBarLaneGrid"),
    prop("LaneGrid className", "string", "dsPropClassName"),
    requiredProp("LaneSection title", "string", "dsPropLiveBarSectionTitle"),
    prop("LaneSection count", "ReactNode", "dsPropLiveBarCount"),
    prop("LaneSection action", "ReactNode", "dsPropPageSectionAction"),
    prop("LaneSection headingLevel", "2 | 3 | 4", "dsPropHeadingLevel", "2"),
    requiredProp("LaneSection children", "ReactNode", "dsPropLiveBarSectionChildren"),
    prop("LaneSection className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocLiveBarDo1", demo: <LiveBarSample connected /> },
      dont: { text: "dsDocLiveBarDont1", demo: <LiveBarSample connected={false} /> },
    },
    {
      do: {
        text: "dsDocLiveBarDo2",
        demo: <QueueNumbersSample firstWaiting={SAMPLE_DOOR.length + 1} />,
      },
      dont: { text: "dsDocLiveBarDont2", demo: <QueueNumbersSample firstWaiting={1} /> },
    },
    {
      do: { text: "dsDocLiveBarDo3", demo: <RoomLanesSample /> },
      dont: { text: "dsDocLiveBarDont3", demo: <RoomLanesSample loose /> },
    },
  ],
  related: ["connection-indicator", "page-header", "page-row", "stale-data-notice"],
};

function SaveBarDemo() {
  const { t, language } = useLocale();
  return <SaveBarForm key={language} name={t("designSystemSampleRoom")} />;
}

function SaveBarForm({ name }: { name: string }) {
  const { t } = useLocale();
  const [saved, setSaved] = useState(name);
  const [draft, setDraft] = useState(saved);
  const [pending, setPending] = useState(false);
  return (
    <form
      noValidate
      className="w-full max-w-md"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        await wait();
        setSaved(draft);
        setPending(false);
      }}
    >
      <FieldRow id="ds-save-bar-name" label={t("name")}>
        <Input
          id="ds-save-bar-name"
          value={draft}
          disabled={pending}
          onChange={(event) => setDraft(event.target.value)}
        />
      </FieldRow>
      <ContextualSaveBar
        dirty={draft !== saved}
        pending={pending}
        disabled={!draft.trim()}
        onDiscard={() => setDraft(saved)}
      />
    </form>
  );
}

function StillSaveBar({
  edited = true,
  pending = false,
  disabled = false,
  error,
}: {
  edited?: boolean;
  pending?: boolean;
  disabled?: boolean;
  error?: string;
}) {
  const { t } = useLocale();
  const saved = t("designSystemSampleRoom");
  return (
    <WindowFrame className="overflow-hidden rounded-surface border bg-background p-(--inset-surface) max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)]">
      <form noValidate onSubmit={(event) => event.preventDefault()}>
        <Field label={t("name")} required>
          {(field) => (
            <Input
              {...field}
              defaultValue={disabled ? "" : edited ? `${saved} 2` : saved}
              disabled={pending}
            />
          )}
        </Field>
        <ContextualSaveBar
          dirty
          pending={pending}
          disabled={disabled}
          error={error}
          onDiscard={() => {}}
        />
      </form>
    </WindowFrame>
  );
}

function FailedSaveBar() {
  const { t } = useLocale();
  return <StillSaveBar error={t("dsSampleSaveError")} />;
}

export const CONTEXTUAL_SAVE_BAR_DOC: ComponentDoc = {
  purpose: "dsDocSaveBarPurpose",
  usage: "dsDocSaveBarUsage",
  accessibility: "dsDocSaveBarA11y",
  preview: (
    <Preview>
      <SaveBarDemo />
    </Preview>
  ),
  playground: ({ pending, disabled, error }) => (
    <StillSaveBar pending={pending === true} disabled={disabled === true} error={String(error)} />
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label="dirty">
        <StillSaveBar />
      </MatrixRow>
      <MatrixRow label="pending">
        <StillSaveBar pending />
      </MatrixRow>
      <MatrixRow label="disabled">
        <StillSaveBar disabled />
      </MatrixRow>
      <MatrixRow label="error">
        <FailedSaveBar />
      </MatrixRow>
    </Preview>
  ),
  props: [
    { ...requiredProp("dirty", "boolean", "dsPropSaveBarDirty"), fixed: true },
    requiredProp("pending", "boolean", "dsPropSaveBarPending"),
    booleanProp("disabled", "dsPropSaveBarDisabled"),
    { ...prop("error", "ReactNode", "dsPropSaveBarError"), sample: "dsSampleSaveError" },
    prop("form", "string", "dsPropSaveBarForm"),
    requiredProp("onDiscard", "() => void", "dsPropSaveBarDiscard"),
  ],
  guidelines: [
    {
      rule: "dsRuleSaveBarDirty",
      why: "dsRuleSaveBarDirtyWhy",
      do: { text: "dsDocSaveBarDo1", demo: <StillSaveBar /> },
      dont: { text: "dsDocSaveBarDont1", demo: <StillSaveBar edited={false} /> },
    },
    {
      rule: "dsRuleSaveBarError",
      why: "dsRuleSaveBarErrorWhy",
      do: { text: "dsRuleSaveBarErrorDo", demo: <FailedSaveBar /> },
      dont: { text: "dsRuleSaveBarErrorDont", demo: <StillSaveBar /> },
    },
  ],
  related: ["form-actions", "draft-submit-bar", "save-status", "annotated-section"],
};

const SETTINGS = ["eventTitle", "venueSectionTitle"] as const;

function SettingsFrame({ children }: { children: ReactNode }) {
  return (
    <div className="@container/settings w-full min-w-0">
      <FormRowsVariant value="settings">
        <SettingsSections>{children}</SettingsSections>
      </FormRowsVariant>
    </div>
  );
}

function SettingsField({ label, value }: { label: "name" | "taglineLabel"; value: string }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <FieldRow id={id} label={t(label)}>
      <Input id={id} key={value} defaultValue={value} />
    </FieldRow>
  );
}

function IdentityFields() {
  const { t } = useLocale();
  return (
    <>
      <SettingsField label="name" value="HackUDC 2027" />
      <SettingsField label="taglineLabel" value={t("surfaceTagline")} />
    </>
  );
}

function IdentitySection({ title }: { title?: string }) {
  return (
    <SettingsFrame>
      <AnnotatedSection title={title}>
        <IdentityFields />
      </AnnotatedSection>
    </SettingsFrame>
  );
}

function GroupedSettings({ split = false }: { split?: boolean }) {
  const { t } = useLocale();
  if (!split) return <IdentitySection title={t("surfaceIdentity")} />;
  return (
    <SettingsFrame>
      <AnnotatedSection title={t("name")}>
        <SettingsField label="name" value="HackUDC 2027" />
      </AnnotatedSection>
      <AnnotatedSection title={t("taglineLabel")}>
        <SettingsField label="taglineLabel" value={t("surfaceTagline")} />
      </AnnotatedSection>
    </SettingsFrame>
  );
}

function GroupedNav() {
  const { t } = useLocale();
  const pages = (["event", "venue"] as const).map((id, index) => ({
    id,
    label: t(SETTINGS[index]),
    href: designSystemHref("settings", `&section=${id}`),
  }));
  return (
    <SettingsNav
      className="w-full max-w-60"
      label={t("sections")}
      current="event"
      groups={[
        { id: "event", label: t("eventTitle"), items: pages },
        {
          id: "people",
          label: t("designSystemSamplePeople"),
          items: [{ id: "team", label: t("designSystemSampleTeam"), href: pages[1].href }],
        },
      ]}
    />
  );
}

function AnnotatedDemo() {
  const { t } = useLocale();
  return (
    <div className="grid min-w-0 gap-8 lg:grid-cols-[11rem_minmax(0,1fr)]">
      <SettingsNav
        label={t("sections")}
        current="eventTitle"
        groups={[
          {
            id: "general",
            items: SETTINGS.map((id) => ({
              id,
              label: t(id),
              href:
                id === "eventTitle"
                  ? designSystemHref("annotated-section")
                  : designSystemHref("settings", "&section=venue"),
            })),
          },
        ]}
      />
      <SettingsFrame>
        <AnnotatedSection title={t("surfaceIdentity")}>
          <IdentityFields />
        </AnnotatedSection>
        <AnnotatedSection title={t("venueSectionTitle")}>
          <FieldRow id="ds-annotated-venue" label={t("venueNameLabel")}>
            <Input id="ds-annotated-venue" defaultValue={t("designSystemSampleRoom")} />
          </FieldRow>
        </AnnotatedSection>
      </SettingsFrame>
    </div>
  );
}

export const ANNOTATED_SECTION_DOC: ComponentDoc = {
  purpose: "dsDocAnnotatedPurpose",
  usage: "dsDocAnnotatedUsage",
  accessibility: "dsDocAnnotatedA11y",
  preview: (
    <Preview className="block">
      <AnnotatedDemo />
    </Preview>
  ),
  playground: ({ title }) => <IdentitySection title={String(title)} />,
  variantNotes: [
    {
      label: "title",
      title: "dsVariantAnnotatedPlain",
      text: "dsVariantAnnotatedPlainText",
      demo: <IdentitySection />,
    },
    {
      label: "SettingsNav groups",
      title: "dsVariantAnnotatedGroups",
      text: "dsVariantAnnotatedGroupsText",
      demo: <GroupedNav />,
    },
  ],
  props: [
    { ...prop("title", "ReactNode", "dsPropAnnotatedTitle"), sample: "surfaceIdentity" },
    requiredProp("children", "ReactNode", "dsPropAnnotatedChildren"),
    requiredProp("SettingsSections children", "ReactNode", "dsPropAnnotatedSections"),
    prop("SettingsSections className", "string", "dsPropClassName"),
    requiredProp("SettingsNav label", "string", "dsPropAnnotatedNavLabel"),
    requiredProp("SettingsNav groups", "{ id, label?, items }[]", "dsPropAnnotatedNavGroups"),
    requiredProp("SettingsNav current", "string | null", "dsPropAnnotatedNavCurrent"),
    prop("SettingsNav className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleAnnotatedGroup",
      why: "dsRuleAnnotatedGroupWhy",
      do: { text: "dsDocAnnotatedDo1", demo: <GroupedSettings /> },
      dont: { text: "dsDocAnnotatedDont1", demo: <GroupedSettings split /> },
    },
  ],
  related: ["form-rows", "contextual-save-bar", "page-section", "underline-nav"],
};

function ActionGroupDemo({ loose = false, start = false }: { loose?: boolean; start?: boolean }) {
  const { t } = useLocale();
  const [draft, setDraft] = useState("");
  const discard = (
    <Button variant="outline" disabled={!draft} onClick={() => setDraft("")}>
      {t("discardAction")}
    </Button>
  );
  const save = <Button onClick={() => setDraft("")}>{t("saveChanges")}</Button>;
  const buttons = (
    <>
      {start ? save : discard}
      {start ? discard : save}
    </>
  );
  return (
    <div className="w-full max-w-sm space-y-3">
      <Input
        aria-label={t("name")}
        placeholder={t("name")}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      {loose ? (
        <div className="flex justify-between">{buttons}</div>
      ) : (
        <ActionGroup className={start ? undefined : "justify-end"}>{buttons}</ActionGroup>
      )}
    </div>
  );
}

function NarrowActions() {
  const { t } = useLocale();
  return (
    <div className="w-56 rounded-control border border-dashed p-(--inset-compact)">
      <ActionGroup>
        <Button>{t("designSystemSampleInvitePeople")}</Button>
        <Button variant="outline">{t("designSystemSampleEdit")}</Button>
        <Button variant="outline">{t("designSystemSampleCopyLink")}</Button>
      </ActionGroup>
    </div>
  );
}

export const ACTION_GROUP_DOC: ComponentDoc = {
  purpose: "dsDocActionGroupPurpose",
  usage: "dsDocActionGroupUsage",
  accessibility: "dsDocActionGroupA11y",
  preview: (
    <Preview>
      <ActionGroupDemo />
    </Preview>
  ),
  variantNotes: [
    {
      label: "default",
      title: "dsVariantActionsStart",
      text: "dsVariantActionsStartText",
      demo: <ActionGroupDemo start />,
    },
    {
      label: 'className="justify-end"',
      title: "dsVariantActionsEnd",
      text: "dsVariantActionsEndText",
      demo: <ActionGroupDemo />,
    },
    {
      label: "flex-wrap",
      title: "dsVariantActionsWrap",
      text: "dsVariantActionsWrapText",
      demo: <NarrowActions />,
    },
  ],
  props: [
    prop("children", "ReactNode", "dsPropActionGroupChildren"),
    prop("className", "string", "dsPropActionGroupClass"),
  ],
  guidelines: [
    {
      rule: "dsRuleActionsTogether",
      why: "dsRuleActionsTogetherWhy",
      do: { text: "dsDocActionGroupDo1", demo: <ActionGroupDemo /> },
      dont: { text: "dsDocActionGroupDont1", demo: <ActionGroupDemo loose /> },
    },
  ],
  related: ["button", "button#position", "form-actions", "page-header"],
};

const SAVE_STATES = ["unsaved", "saving", "saved", "error"] as const satisfies readonly SaveState[];

function FormActionsDemo() {
  const { t } = useLocale();
  const [draft, setDraft] = useState("");
  const [state, setState] = useState<SaveState>("saved");
  return (
    <form
      noValidate
      className="w-full max-w-lg space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setState("saving");
        await wait();
        setState("saved");
      }}
    >
      <Input
        aria-label={t("name")}
        placeholder={t("name")}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setState("unsaved");
        }}
      />
      <FormActions pending={state === "saving"} state={state} disabled={state === "saved"} />
    </form>
  );
}

function FormActionsVariants() {
  const { t } = useLocale();
  const [count, setCount] = useState(0);
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setCount((current) => current + 1);
      }}
    >
      <MatrixRow label="submitLabel, secondaryActions">
        <span className="text-sm tabular-nums">{count}</span>
        <div className="min-w-0 flex-1">
          <FormActions
            pending={false}
            state="saved"
            submitLabel={t("addAction")}
            secondaryActions={
              <Button variant="outline" disabled={count === 0} onClick={() => setCount(0)}>
                {t("cancel")}
              </Button>
            }
          />
        </div>
      </MatrixRow>
    </form>
  );
}

function FailedSave({ told }: { told: boolean }) {
  return (
    <form noValidate className="w-full" onSubmit={(event) => event.preventDefault()}>
      <FormActions state={told ? "error" : "saved"} pending={false} />
    </form>
  );
}

export const FORM_ACTIONS_DOC: ComponentDoc = {
  purpose: "dsDocFormActionsPurpose",
  usage: "dsDocFormActionsUsage",
  accessibility: "dsDocFormActionsA11y",
  playground: ({ state, pending, disabled }) => (
    <form noValidate className="w-full" onSubmit={(event) => event.preventDefault()}>
      <FormActions
        state={state as SaveState}
        pending={pending === true}
        disabled={disabled === true}
      />
    </form>
  ),
  preview: (
    <Preview>
      <FormActionsDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <FormActionsVariants />
    </Preview>
  ),
  props: [
    {
      ...requiredProp(
        "state",
        '"saved" | "saving" | "unsaved" | "error"',
        "dsPropFormActionsState",
      ),
      values: SAVE_STATES,
    },
    requiredProp("pending", "boolean", "dsPropFormActionsPending"),
    booleanProp("disabled", "dsPropFormActionsDisabled"),
    prop("secondaryActions", "ReactNode", "dsPropFormActionsSecondary"),
    prop("submitLabel", "string", "dsPropFormActionsLabel"),
  ],
  guidelines: [
    {
      do: { text: "dsDocFormActionsDo1", demo: <FailedSave told /> },
      dont: { text: "dsDocFormActionsDont1", demo: <FailedSave told={false} /> },
    },
  ],
  related: [
    "button#position",
    "save-status",
    "submit-button",
    "contextual-save-bar",
    "action-group",
  ],
};

function InlineConfirmDemo({ variant }: { variant?: "bar" }) {
  const { t } = useLocale();
  const { rows, setRows, remove } = useDemoRows(SAMPLE_PEOPLE.slice(0, 2));
  const [asking, setAsking] = useState<string | null>(null);
  if (rows.length === 0)
    return (
      <EmptyState
        art="contacts"
        title={t("designSystemSampleEmpty")}
        action={
          <Button variant="outline" onClick={() => setRows(SAMPLE_PEOPLE.slice(0, 2))}>
            {t("designSystemReset")}
          </Button>
        }
      />
    );
  return (
    <ul className="w-full divide-y">
      {rows.map((person) => (
        <li key={person.id} className="py-3">
          {asking === person.id ? (
            <InlineConfirm
              destructive
              variant={variant}
              title={`${t("remove")}: ${person.name}`}
              description={t("designSystemSampleRemoveBody", { name: person.name })}
              cancelLabel={t("cancel")}
              confirmLabel={t("remove")}
              onCancel={() => setAsking(null)}
              onConfirm={() => {
                setAsking(null);
                remove([person.id]);
              }}
            />
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-sm">{person.name}</span>
              <Button variant="outline" onClick={() => setAsking(person.id)}>
                {t("remove")}
                <span className="sr-only">{person.name}</span>
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function ConfirmLabel({ generic = false }: { generic?: boolean }) {
  const { t } = useLocale();
  const [asking, setAsking] = useState(false);
  const { name } = SAMPLE_PEOPLE[0];
  if (!asking)
    return (
      <Button variant="outline" onClick={() => setAsking(true)}>
        {t("remove")}
      </Button>
    );
  return (
    <InlineConfirm
      destructive
      className="w-full"
      title={`${t("remove")}: ${name}`}
      description={t("designSystemSampleRemoveBody", { name })}
      cancelLabel={t("cancel")}
      confirmLabel={generic ? "OK" : t("remove")}
      onCancel={() => setAsking(false)}
      onConfirm={() => setAsking(false)}
    />
  );
}

export const INLINE_CONFIRM_DOC: ComponentDoc = {
  purpose: "dsDocInlineConfirmPurpose",
  usage: "dsDocInlineConfirmUsage",
  accessibility: "dsDocInlineConfirmA11y",
  preview: (
    <Preview>
      <InlineConfirmDemo />
    </Preview>
  ),
  variantNotes: [
    { label: "box", text: "dsDocInlineConfirmBox" },
    { label: "bar", text: "dsDocInlineConfirmBar" },
  ],
  variants: (
    <Preview>
      <InlineConfirmDemo variant="bar" />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropInlineConfirmTitle"),
    requiredProp("description", "string", "dsPropInlineConfirmDescription"),
    requiredProp("cancelLabel", "string", "dsPropInlineConfirmCancel"),
    requiredProp("confirmLabel", "string", "dsPropInlineConfirmConfirm"),
    requiredProp("onCancel", "() => void", "dsPropInlineConfirmOnCancel"),
    requiredProp("onConfirm", "() => void", "dsPropInlineConfirmOnConfirm"),
    booleanProp("destructive", "dsPropInlineConfirmDestructive"),
    booleanProp("pending", "dsPropInlineConfirmPending"),
    prop("variant", '"box" | "bar"', "dsPropInlineConfirmVariant", '"box"'),
    prop("active", "boolean", "dsPropInlineConfirmActive", "true"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocInlineConfirmDo1", demo: <ConfirmLabel /> },
      dont: { text: "dsDocInlineConfirmDont1", demo: <ConfirmLabel generic /> },
    },
  ],
  related: ["messages", "alert-modal", "button", "toast", "version-history"],
};

function InlineTextFormDemo({
  multiline = false,
  blank = false,
  required = false,
  restoresBlank = false,
  failure,
}: {
  multiline?: boolean;
  blank?: boolean;
  required?: boolean;
  /** The mistake: a blank text is dropped without a word. */
  restoresBlank?: boolean;
  /** What a failed save does with the draft. */
  failure?: "keep" | "lose";
}) {
  const { t } = useLocale();
  const id = useId();
  const label = t(multiline ? "designSystemSampleDescription" : "name");
  const sample = multiline ? t("designSystemSampleInfoBody") : SAMPLE_PEOPLE[0].name;
  const [edited, setEdited] = useState<{ text: string | null } | null>(
    blank ? { text: null } : null,
  );
  const value = edited ? edited.text : sample;
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex min-h-control w-full max-w-md items-start gap-3">
      {editing ? (
        <InlineTextForm
          id={id}
          label={label}
          value={value}
          multiline={multiline}
          required={required}
          maxLength={multiline ? 200 : 60}
          className="min-w-0 flex-1"
          onSave={async (next) => {
            await wait();
            if (failure) {
              toast.error(t("designSystemSampleSaveError"));
              return failure === "lose";
            }
            if (next || !restoresBlank) setEdited({ text: next });
            return true;
          }}
          onClose={() => setEditing(false)}
        />
      ) : (
        <>
          <span className="min-w-0 flex-1 self-center text-sm">{value ?? t("notSet")}</span>
          <Button id={inlineEditorTriggerId(id)} variant="outline" onClick={() => setEditing(true)}>
            {t("designSystemSampleEdit")}
            <span className="sr-only">{label}</span>
          </Button>
        </>
      )}
    </div>
  );
}

export const INLINE_TEXT_FORM_DOC: ComponentDoc = {
  purpose: "dsDocTextFormPurpose",
  usage: "dsDocTextFormUsage",
  accessibility: "dsDocTextFormA11y",
  preview: (
    <Preview>
      <InlineTextFormDemo />
    </Preview>
  ),
  variantNotes: [
    {
      label: "multiline",
      title: "dsVariantTextFormLong",
      text: "dsVariantTextFormLongText",
      demo: <InlineTextFormDemo multiline />,
    },
  ],
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label={"value={null}"}>
        <InlineTextFormDemo blank />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("id", "string", "dsPropTextFormId"),
    prop("label", "string", "dsPropTextFormLabel"),
    requiredProp("value", "string | null", "dsPropTextFormValue"),
    requiredProp("onSave", "(next: string | null) => Promise<unknown>", "dsPropTextFormSave"),
    requiredProp("onClose", "(focusWithin: boolean) => void", "dsPropTextFormClose"),
    booleanProp("multiline", "dsPropTextFormMultiline"),
    booleanProp("required", "dsPropTextFormRequired"),
    prop("maxLength", "number", "dsPropInlineMaxLength"),
    prop("placeholder", "string", "dsPropInlineTextPlaceholder"),
    prop("closesOnLeave", "boolean", "dsPropTextFormClosesOnLeave", "false"),
    prop("ref", "Ref<InlineTextFormHandle>", "dsPropTextFormRef"),
    prop("className", "string", "dsPropClassName"),
    prop("actionsClassName", "string", "dsPropTextFormActionsClass"),
  ],
  guidelines: [
    {
      rule: "dsRuleTextFormFailure",
      why: "dsRuleTextFormFailureWhy",
      do: { text: "dsDocTextFormDo1", demo: <InlineTextFormDemo failure="keep" /> },
      dont: { text: "dsDocTextFormDont1", demo: <InlineTextFormDemo failure="lose" /> },
    },
    {
      rule: "dsRuleInlineRequired",
      why: "dsRuleInlineRequiredWhy",
      do: { text: "dsRuleInlineRequiredDo", demo: <InlineTextFormDemo required /> },
      dont: { text: "dsRuleInlineRequiredDont", demo: <InlineTextFormDemo restoresBlank /> },
    },
  ],
  related: ["inline-text-cell", "property-list", "side-panel-editor", "row-actions"],
};

function DisclosureDemo() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(() => SAMPLE_PEOPLE.slice(0, 2));
  const [draft, setDraft] = useState("");
  return (
    <div className="w-full max-w-md">
      <PageSection
        title={t("designSystemSamplePeople")}
        action={
          <DisclosureButton open={open} controls="ds-disclosure-form" onOpenChange={setOpen}>
            {t("addAction")}
          </DisclosureButton>
        }
      >
        <DisclosureRegion id="ds-disclosure-form" open={open}>
          <form
            noValidate
            className="flex gap-2 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!draft.trim()) return;
              setPeople((current) => [
                ...current,
                { ...current[0], id: `new-${current.length}`, name: draft.trim() },
              ]);
              setDraft("");
              setOpen(false);
            }}
          >
            <Input
              aria-label={t("name")}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button type="submit">{t("saveChanges")}</Button>
          </form>
        </DisclosureRegion>
        <RowList>
          {people.map((person) => (
            <PageRow key={person.id} href={null} title={person.name} />
          ))}
        </RowList>
      </PageSection>
    </div>
  );
}

function DisclosureSample({
  initial = false,
  text = "addAction",
}: {
  initial?: boolean;
  text?: MessageKey;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(initial);
  const region = useId();
  return (
    <div className="w-full max-w-60 space-y-2">
      <DisclosureButton open={open} controls={region} onOpenChange={setOpen}>
        {t(text)}
      </DisclosureButton>
      <DisclosureRegion id={region} open={open}>
        <Input aria-label={t("name")} />
      </DisclosureRegion>
    </div>
  );
}

/** What is left on screen once Ada was saved. */
function SavedInline({ open }: { open?: boolean }) {
  return (
    <div className="space-y-2">
      <DisclosureSample key={String(open)} initial={open} />
      <p>Ada Lovelace</p>
    </div>
  );
}

export const DISCLOSURE_BUTTON_DOC: ComponentDoc = {
  purpose: "dsDocDisclosureButtonPurpose",
  usage: "dsDocDisclosureButtonUsage",
  accessibility: "dsDocDisclosureButtonA11y",
  anatomy: BUTTON_ANATOMY.disclosureButton,
  preview: (
    <Preview>
      <DisclosureDemo />
    </Preview>
  ),
  playground: ({ open }) => <DisclosureSample key={String(open)} initial={open === true} />,
  states: (
    <Preview className="block space-y-3">
      <MatrixRow label="open={false}">
        <DisclosureSample />
      </MatrixRow>
      <MatrixRow label="open">
        <DisclosureSample initial />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("open", "boolean", "dsPropDisclosureButtonOpen"),
    requiredProp("controls", "string", "dsPropDisclosureButtonControls"),
    requiredProp("onOpenChange", "(open: boolean) => void", "dsPropDisclosureButtonChange"),
    requiredProp("children", "ReactNode", "dsPropDisclosureButtonChildren"),
  ],
  guidelines: [
    {
      rule: "dsDisclosureButtonRuleWords",
      why: "dsDisclosureButtonRuleWordsWhy",
      do: { text: "dsDisclosureButtonRuleWordsDo", demo: <DisclosureSample initial /> },
      dont: { text: "dsDocDisclosureButtonDont1", demo: <DisclosureSample initial text="close" /> },
    },
    {
      rule: "dsDisclosureButtonRuleClose",
      why: "dsDisclosureButtonRuleCloseWhy",
      do: { text: "dsDocDisclosureButtonDo1", demo: <SavedInline /> },
      dont: { text: "dsDisclosureButtonRuleCloseDont", demo: <SavedInline open /> },
    },
  ],
  related: ["collapsible", "page-section", "side-panel-editor"],
};

function BackLinkDemo() {
  const { t } = useLocale();
  return (
    <div className="flex items-center gap-2">
      <BackLink
        useOrigin={false}
        href={designSystemHref("index")}
        label={t("designSystemSamplePeople")}
      />
      <span className="type-page-title">Ada Lovelace</span>
    </div>
  );
}

function NamedArrow({ label }: { label: string }) {
  const { t } = useLocale();
  return (
    <span className="flex items-center gap-2">
      <BackLink useOrigin={false} href={designSystemHref("index")} label={label} />
      <span className="type-meta">{t("backToParent", { name: label })}</span>
    </span>
  );
}

function ArrowName({ vague = false }: { vague?: boolean }) {
  const { t } = useLocale();
  return <NamedArrow label={t(vague ? "back" : "designSystemSamplePeople")} />;
}

export const BACK_LINK_DOC: ComponentDoc = {
  purpose: "dsDocBackLinkPurpose",
  usage: "dsDocBackLinkUsage",
  accessibility: "dsDocBackLinkA11y",
  preview: (
    <Preview>
      <BackLinkDemo />
    </Preview>
  ),
  props: [
    requiredProp("href", "string", "dsPropBackLinkHref"),
    requiredProp("label", "string", "dsPropBackLinkLabel"),
    {
      name: "useOrigin",
      type: "boolean",
      default: "true",
      description: "dsPropBackLinkOrigin",
      fixed: true,
    },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleBackLinkName",
      why: "dsRuleBackLinkNameWhy",
      do: { text: "dsDocBackLinkDo1", demo: <ArrowName /> },
      dont: { text: "dsDocBackLinkDont1", demo: <ArrowName vague /> },
    },
  ],
  related: ["link-button", "page-header", "record-layout"],
};

const TALKS = [
  { day: "fri", title: "openingCeremonyPlaceholder", start: 9 * 60, end: 10 * 60 },
  { day: "fri", title: "meal", start: 18 * 60, end: 19 * 60 + 30 },
  { day: "sat", title: "talk", start: 9 * 60 + 30, end: 10 * 60 + 30 },
  { day: "sat", title: "judgingTabLabel", start: 17 * 60, end: 19 * 60 },
] as const;
const DAYS = [
  { key: "fri", date: "2027-02-26T12:00:00Z" },
  { key: "sat", date: "2027-02-27T12:00:00Z" },
];
const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const NOW = { resource: "sat", minute: 10 * 60 + 5, label: "10:05", iso: "2027-02-27T10:05" };

type Talk = (typeof TALKS)[number];

function useTalkDays() {
  const { language } = useLocale();
  const day = dateFormat(language, { weekday: "short", day: "numeric" });
  return DAYS.map(({ key, date }) => ({ key, label: day.format(new Date(date)) }));
}

function TimeGridDemo({
  day,
  folded = true,
  whole,
}: {
  day?: Talk["day"];
  folded?: boolean;
  whole?: boolean;
}) {
  const { t } = useLocale();
  const days = useTalkDays().filter(({ key }) => !day || key === day);
  const shown = TALKS.filter((talk) => !day || talk.day === day);
  const axis = timeAxis(
    folded ? timeWindows([...shown], { pad: 0, minGap: 120 }) : [{ from: 0, to: 24 * 60 }],
    72,
  );
  return (
    <TimeGrid
      resources={days}
      axis={axis}
      now={NOW}
      whole={whole}
      renderHeader={(resource) => (
        <DayHeading label={String(resource.label)} isToday={resource.key === NOW.resource} />
      )}
      renderResource={(resource) =>
        TALKS.filter((talk) => talk.day === resource.key).map((talk) => {
          const place = axis.place(talk.start, talk.end);
          const height = Number(place.height);
          return (
            <div
              key={talk.title}
              className={`${timeBlockClass(height)} inset-x-1 border-l-chart-1 bg-background`}
              style={place}
            >
              <span className={timeBlockTitleClass(height)}>{t(talk.title)}</span>
              <span className="type-meta tabular-nums">
                {`${clock(talk.start)} - ${clock(talk.end)}`}
              </span>
            </div>
          );
        })
      }
    />
  );
}

function TimeGridRowsDemo({ hours = "label" }: { hours?: "label" | "block" }) {
  const { t } = useLocale();
  const axis = timeAxis([{ from: 6 * 60, to: 24 * 60 }], 60, "horizontal");
  return (
    <TimeGridRows
      className="w-full"
      resources={useTalkDays().map(({ key, label }) => ({
        key,
        label: (
          <div className="min-w-0">
            <p className="type-subheading">{label}</p>
            {hours === "label" &&
              TALKS.filter((talk) => talk.day === key).map((talk) => (
                <p key={talk.title} className="type-meta tabular-nums">
                  {`${clock(talk.start)}–${clock(talk.end)}`}
                </p>
              ))}
          </div>
        ),
      }))}
      axis={axis}
      now={NOW}
      renderResource={(resource) =>
        TALKS.filter((talk) => talk.day === resource.key).map((talk) => (
          <HoverHint key={talk.title} text={t(talk.title)}>
            <span
              role="img"
              aria-label={`${t(talk.title)}, ${clock(talk.start)} - ${clock(talk.end)}`}
              className="absolute inset-y-1 content-center truncate rounded-mark bg-chart-1 px-2 text-background type-label"
              style={axis.place(talk.start, talk.end)}
            >
              {hours === "block" && `${clock(talk.start)}–${clock(talk.end)}`}
            </span>
          </HoverHint>
        ))
      }
    />
  );
}

function DayGrid({ folded }: { folded?: boolean }) {
  return (
    <div className="max-h-88 w-full min-w-0 overflow-hidden">
      <TimeGridDemo day="sat" folded={folded} />
    </div>
  );
}

export const TIME_GRID_DOC: ComponentDoc = {
  purpose: "dsDocTimeGridPurpose",
  usage: "dsDocTimeGridUsage",
  accessibility: "dsDocTimeGridA11y",
  preview: (
    <Preview className="block">
      <TimeGridDemo />
    </Preview>
  ),
  variantNotes: [
    {
      label: "TimeGridRows",
      title: "dsVariantTimeGridRows",
      text: "dsDocTimeGridRows",
      demo: <TimeGridRowsDemo />,
    },
  ],
  props: [
    requiredProp("resources", "{ key, label }[]", "dsPropTimeGridResources"),
    requiredProp("axis", "TimeAxis", "dsPropTimeGridAxis"),
    requiredProp("renderResource", "(resource, index) => ReactNode", "dsPropTimeGridRender"),
    prop("now", "{ resource, minute, label?, iso? } | null", "dsPropTimeGridNow"),
    prop("resourceProps", "(resource, index) => div props", "dsPropTimeGridResourceProps"),
    prop("renderHeader", "(resource, index) => ReactNode", "dsPropTimeGridHeader"),
    prop("scrollTo", "number", "dsPropTimeGridScrollTo"),
    prop("scrollKey", "string", "dsPropTimeGridScrollKey"),
    prop("scrollerRef", "RefObject<HTMLDivElement | null>", "dsPropTimeGridScroller"),
    prop("above", "ReactNode", "dsPropTimeGridAbove"),
    { ...booleanProp("fill", "dsPropTimeGridFill"), fixed: true },
    booleanProp("whole", "dsPropTimeGridWhole"),
    prop("gridClassName", "string", "dsPropTimeGridClass"),
    prop("TimeGridRows className", "string", "dsPropClassName"),
    requiredProp("DayHeading label", "string", "dsPropTimeGridDayLabel"),
    requiredProp("DayHeading isToday", "boolean", "dsPropTimeGridDayToday"),
  ],
  guidelines: [
    {
      rule: "dsRuleTimeGridFold",
      why: "dsRuleTimeGridFoldWhy",
      do: { text: "dsDocTimeGridDo1", demo: <DayGrid /> },
      dont: { text: "dsDocTimeGridDont1", demo: <DayGrid folded={false} /> },
    },
    {
      rule: "dsRuleTimeGridWhole",
      why: "dsRuleTimeGridWholeWhy",
      do: {
        text: "dsDocTimeGridDo2",
        demo: (
          <div className="w-full min-w-0">
            <TimeGridDemo day="sat" whole />
          </div>
        ),
      },
      dont: {
        text: "dsDocTimeGridDont2",
        demo: (
          <div className="h-40 w-full min-w-0 overflow-auto">
            <TimeGridDemo day="sat" whole />
          </div>
        ),
      },
    },
    {
      rule: "dsRuleTimeGridHours",
      why: "dsRuleTimeGridHoursWhy",
      do: { text: "dsDocTimeGridDo3", demo: <TimeGridRowsDemo /> },
      dont: { text: "dsDocTimeGridDont3", demo: <TimeGridRowsDemo hours="block" /> },
    },
  ],
  related: ["data-table", "chart-panel"],
};
