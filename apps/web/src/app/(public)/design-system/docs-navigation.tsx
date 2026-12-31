"use client";

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { CalendarBlankIcon } from "@phosphor-icons/react/dist/csr/CalendarBlank";
import { CircleDashedIcon } from "@phosphor-icons/react/dist/csr/CircleDashed";
import { ListIcon } from "@phosphor-icons/react/dist/csr/List";
import { SquaresFourIcon } from "@phosphor-icons/react/dist/csr/SquaresFour";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useId, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { CountChip } from "@/components/common/count-chip";
import { EmptyState } from "@/components/common/empty-state";
import { FilterChip } from "@/components/common/filter-chip";
import { type FilterDefinition, FilterMenu } from "@/components/common/filter-menu";
import { ListToolbar } from "@/components/common/list-toolbar";
import { RangePager } from "@/components/common/range-pager";
import { SegmentedControl } from "@/components/common/segmented-control";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { booleanProp, type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";
import { designSystemHref, SAMPLE_PEOPLE, UNAVAILABLE } from "./samples";
import { useDemoRequest } from "./use-demo-request";

const VIEWS = ["overview", "team", "notes"] as const;
type View = (typeof VIEWS)[number];

const VIEW_LABEL = {
  overview: "designSystemSampleOverview",
  team: "designSystemSampleTeam",
  notes: "notesLabel",
} as const satisfies Record<View, MessageKey>;

const TEAM = SAMPLE_PEOPLE.slice(0, 3);

function ProjectViews({ keepNotes, start = "overview" }: { keepNotes?: boolean; start?: View }) {
  const { t } = useLocale();
  const id = useId();
  const [view, setView] = useState<View>(start);
  const [edited, setEdited] = useState(false);
  return (
    <Tabs value={view} onValueChange={(value) => setView(value as View)} className="w-full">
      <UnderlineNav
        label="Open Campus"
        value={view}
        onValueChange={(next) => {
          setView(next);
          if (!keepNotes) setEdited(false);
        }}
        items={VIEWS.map((value) => ({
          value,
          label: t(VIEW_LABEL[value]),
          unsaved: value === "notes" && edited,
        }))}
      />
      <TabsContent value="overview" className="pt-3 text-sm">
        {t("surfaceProjectSummary")}
      </TabsContent>
      <TabsContent value="team" className="pt-3 text-sm">
        {TEAM.map((person) => person.name).join(", ")}
      </TabsContent>
      <TabsContent
        value="notes"
        forceMount={keepNotes || undefined}
        className="space-y-2 pt-3 data-[state=inactive]:hidden"
      >
        <Label htmlFor={id}>{t("notesLabel")}</Label>
        <Textarea
          id={id}
          rows={2}
          onChange={(event) => setEdited(event.target.value.trim() !== "")}
        />
      </TabsContent>
    </Tabs>
  );
}

const SECTIONS = [
  "designSystemSampleOverview",
  "applications",
  "schedule",
  "logistics",
  "sponsors",
  "designSystemViewSettings",
] as const satisfies readonly MessageKey[];

/** Each link sets `tab` in the address, as the app's own views do. */
function SectionLinks({ narrow, reversed }: { narrow?: boolean; reversed?: boolean }) {
  const { t } = useLocale();
  const open = useSearchParams()?.get("tab") ?? SECTIONS[0];
  return (
    <div className={narrow ? "w-72 max-w-full" : "w-full min-w-0"}>
      <UnderlineNav
        label={t("designSystemTitle")}
        items={(reversed ? [...SECTIONS].reverse() : SECTIONS).map((section) => ({
          label: t(section),
          href: designSystemHref("underline-nav", `&tab=${section}`),
          current: section === open,
          count: section === "applications" ? 24 : undefined,
          badge:
            section === "logistics" ? (
              <CountChip>
                <WarningIcon aria-hidden="true" />2
              </CountChip>
            ) : undefined,
        }))}
      />
    </div>
  );
}

function DisplayAsNavigation() {
  const { t } = useLocale();
  const [view, setView] = useState("list");
  return (
    <Tabs value={view} onValueChange={setView} className="w-full">
      <UnderlineNav
        label={t("scheduleView")}
        value={view}
        onValueChange={setView}
        items={[
          { value: "list", label: t("scheduleList") },
          { value: "calendar", label: t("scheduleCalendar") },
        ]}
      />
      <TabsContent value="list" />
      <TabsContent value="calendar" />
    </Tabs>
  );
}

/** Two views with a panel each; `children` receives the open one. */
function PlainViews({
  labels,
  children,
}: {
  labels: readonly [MessageKey, MessageKey];
  children?: (view: number) => ReactNode;
}) {
  const { t } = useLocale();
  const [view, setView] = useState("0");
  return (
    <Tabs value={view} onValueChange={setView} className="w-full">
      <UnderlineNav
        label="Open Campus"
        value={view}
        onValueChange={setView}
        items={labels.map((label, index) => ({ value: String(index), label: t(label) }))}
      />
      {labels.map((label, index) => (
        <TabsContent key={label} value={String(index)} className="min-h-8 pt-3 text-sm">
          {children?.(index)}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function SharedState({ buried = false }: { buried?: boolean }) {
  const { t } = useLocale();
  const state = <StatusBadge tone="warning">{t("designSystemSamplePending")}</StatusBadge>;
  return (
    <div className="w-full space-y-2">
      <div className="flex items-center gap-3">
        <p className="type-label">Open Campus</p>
        {!buried && state}
      </div>
      <PlainViews labels={["designSystemSampleTeam", "notesLabel"]}>
        {(view) => buried && view === 0 && state}
      </PlainViews>
    </div>
  );
}

const FIGURES = [
  ["applications", 534],
  ["projects", 87],
] as const;

function Figures({ split = false }: { split?: boolean }) {
  const { t } = useLocale();
  if (split)
    return (
      <PlainViews labels={[FIGURES[0][0], FIGURES[1][0]]}>
        {(view) => <span className="tabular-nums">{FIGURES[view][1]}</span>}
      </PlainViews>
    );
  return (
    <dl className="flex gap-8 text-sm">
      {FIGURES.map(([label, value]) => (
        <div key={label}>
          <dt className="type-meta">{t(label)}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const UNDERLINE_NAV_DOC: ComponentDoc = {
  purpose: "dsDocUnderlineNavPurpose",
  usage: "dsDocUnderlineNavUsage",
  related: ["tabs", "segmented-control", "count-chip", "page-header"],
  accessibility: "dsDocUnderlineNavA11y",
  preview: (
    <Preview>
      <ProjectViews keepNotes />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-4">
      <MatrixRow label="href, count, badge">
        <SectionLinks />
      </MatrixRow>
      <MatrixRow label="overflow, ≥ 768 px">
        <SectionLinks narrow />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropUnderlineNavLabel"),
    requiredProp("items", "UnderlineNavLink[] | UnderlineNavTab[]", "dsPropUnderlineNavItems"),
    prop("value", "string", "dsPropUnderlineNavValue"),
    prop("onValueChange", "(value: string) => void", "dsPropUnderlineNavValueChange"),
    requiredProp("items[].label", "string", "dsPropUnderlineNavItemLabel"),
    prop("items[].value", "string", "dsPropUnderlineNavItemValue"),
    prop("items[].href", "string", "dsPropUnderlineNavItemHref"),
    prop("items[].current", "boolean", "dsPropUnderlineNavItemCurrent"),
    prop("items[].count", "number", "dsPropUnderlineNavItemCount"),
    prop("items[].badge", "ReactNode", "dsPropUnderlineNavItemBadge"),
    {
      ...booleanProp("items[].unsaved", "dsPropUnderlineNavItemUnsaved"),
      fixed: true,
    },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocUnderlineNavDo1", demo: <ProjectViews keepNotes /> },
      dont: { text: "dsDocUnderlineNavDont1", demo: <DisplayAsNavigation /> },
    },
    {
      rule: "dsRuleViewsOrder",
      why: "dsRuleViewsOrderWhy",
      do: { text: "dsRuleViewsOrderDo", demo: <SectionLinks narrow /> },
      dont: { text: "dsRuleViewsOrderDont", demo: <SectionLinks narrow reversed /> },
    },
    {
      rule: "dsRuleViewsName",
      why: "dsRuleViewsNameWhy",
      do: {
        text: "dsRuleViewsNameDo",
        demo: <PlainViews labels={["designSystemSampleTeam", "notesLabel"]} />,
      },
      dont: {
        text: "dsRuleViewsNameDont",
        demo: (
          <PlainViews
            labels={["designSystemSampleOpenCampusTeam", "designSystemSampleOpenCampusNotes"]}
          />
        ),
      },
    },
    {
      rule: "dsRuleViewsShared",
      do: { text: "dsRuleViewsSharedDo", demo: <SharedState /> },
      dont: { text: "dsRuleViewsSharedDont", demo: <SharedState buried /> },
    },
    {
      rule: "dsRuleViewsCompare",
      why: "dsRuleViewsCompareWhy",
      do: { text: "dsRuleViewsCompareDo", demo: <Figures /> },
      dont: { text: "dsRuleViewsCompareDont", demo: <Figures split /> },
    },
  ],
};

function DisplayControl({ icons }: { icons?: boolean }) {
  const { t } = useLocale();
  const [value, setValue] = useState("list");
  return (
    <SegmentedControl
      label={t("scheduleView")}
      value={value}
      onValueChange={setValue}
      items={[
        { value: "list", label: t("scheduleList"), icon: icons ? ListIcon : undefined },
        {
          value: "calendar",
          label: t("scheduleCalendar"),
          icon: icons ? CalendarBlankIcon : undefined,
        },
      ]}
    />
  );
}

function PagesAsSegments() {
  const { t } = useLocale();
  const [value, setValue] = useState("applications");
  return (
    <SegmentedControl
      label={t("designSystemTitle")}
      value={value}
      onValueChange={setValue}
      items={(["applications", "sponsors"] as const).map((page) => ({
        value: page,
        label: t(page),
      }))}
    />
  );
}

function RowsAsSegments() {
  const { t } = useLocale();
  const [value, setValue] = useState("all");
  return (
    <SegmentedControl
      label={t("statusColumn")}
      value={value}
      onValueChange={setValue}
      items={[
        { value: "all", label: t("viewAll") },
        { value: "active", label: t("rolesActiveView") },
      ]}
    />
  );
}

export const SEGMENTED_DOC: ComponentDoc = {
  purpose: "dsDocSegmentedControlPurpose",
  usage: "dsDocSegmentedControlUsage",
  related: [
    "underline-nav",
    "list-toolbar",
    "select",
    "radio-group",
    "permission-state-control",
    "scale-buttons",
  ],
  accessibility: "dsDocSegmentedControlA11y",
  preview: (
    <Preview>
      <DisplayControl />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label="icon, < 768 px">
        <DisplayControl icons />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("label", "string", "dsPropSegmentedLabel"),
    requiredProp("value", "string", "dsPropSegmentedValueOnvaluechange"),
    requiredProp("onValueChange", "(value: string) => void", "dsPropOnChange"),
    requiredProp("items", "{ value, label, icon? }[]", "dsPropSegmentedItems"),
    booleanProp("disabled", "dsPropDisabled"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSegmentedControlDo1", demo: <DisplayControl /> },
      dont: { text: "dsDocSegmentedControlDont1", demo: <PagesAsSegments /> },
    },
    {
      rule: "dsRuleSegmentedFilter",
      why: "dsRuleSegmentedFilterWhy",
      do: { text: "dsRuleSegmentedFilterDo", demo: <FilterDemo selected={["Acme"]} /> },
      dont: { text: "dsRuleSegmentedFilterDont", demo: <RowsAsSegments /> },
    },
  ],
};

export const TABS_DOC: ComponentDoc = {
  purpose: "dsDocTabsPurpose",
  usage: "dsDocTabsUsage",
  accessibility: "dsDocTabsA11y",
  preview: (
    <Preview>
      <ProjectViews keepNotes />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="TabsContent">
        <ProjectViews start="notes" />
      </MatrixRow>
      <MatrixRow label="forceMount">
        <ProjectViews keepNotes start="notes" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    prop("value", "string", "dsPropTabsValue"),
    prop("onValueChange", "(value: string) => void", "dsPropOnChange"),
    prop("className", "string", "dsPropClassName"),
    requiredProp("TabsContent value", "string", "dsPropTabsContent"),
    prop("TabsContent forceMount", "true", "dsPropTabsForceMount"),
    prop("TabsContent className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocTabsDo1", demo: <ProjectViews keepNotes /> },
      dont: {
        text: "dsDocTabsDont1",
        demo: (
          <div className="w-full">
            <DisplayAsNavigation />
            <ProjectViews keepNotes />
          </div>
        ),
      },
    },
  ],
  related: ["underline-nav", "segmented-control"],
};

const COMPANIES = [
  "Acme",
  "Contoso",
  "Fabrikam",
  "Globex",
  "Initech",
  "Northwind",
  "Tailspin",
  "Umbrella",
];

const LISTED = SAMPLE_PEOPLE.slice(0, 6).map((person, index) => ({
  ...person,
  company: COMPANIES[index % 3],
}));

function useSampleFilters() {
  const { t } = useLocale();
  const [companies, setCompanies] = useState<string[]>([]);
  const [status, setStatus] = useState("all");
  const filters: FilterDefinition[] = [
    {
      id: "company",
      label: t("designSystemSampleCompany"),
      icon: BuildingsIcon,
      type: "multiple",
      value: companies,
      onChange: setCompanies,
      options: COMPANIES.map((company) => ({
        value: company,
        label: company,
        count: LISTED.filter((person) => person.company === company).length,
      })),
    },
    {
      id: "status",
      label: t("designSystemSampleStatus"),
      icon: CircleDashedIcon,
      type: "single",
      value: status,
      resetValue: "all",
      onChange: setStatus,
      options: [
        { value: "all", label: t("designSystemSampleAll") },
        { value: "confirmed", label: t("confirmed"), tone: "success" },
        { value: "pending", label: t("designSystemSamplePending"), tone: "warning" },
      ],
    },
  ];
  const matches = (person: (typeof LISTED)[number]) =>
    (companies.length === 0 || companies.includes(person.company)) &&
    (status === "all" || person.confirmed === (status === "confirmed"));
  const clear = () => {
    setCompanies([]);
    setStatus("all");
  };
  return { filters, matches, clear };
}

function PeopleList({ initial = [] }: { initial?: readonly string[] }) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [view, setView] = useState("list");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set(initial));
  const { filters, matches, clear } = useSampleFilters();
  const needle = normalizeSearchText(query);
  const people = LISTED.filter(
    (person) => matches(person) && normalizeSearchText(person.name).includes(needle),
  );
  const exportPeople = () => toast.info(t("surfaceDecisionHelp"));
  return (
    <div className="w-full space-y-3">
      <ListToolbar
        search={{ label: t("designSystemSampleSearch"), value: query, onValueChange: setQuery }}
        filters={filters}
        scope={
          <SegmentedControl
            label={t("judgingMenuView")}
            value={view}
            onValueChange={setView}
            items={[
              { value: "list", label: t("scheduleList"), icon: ListIcon },
              { value: "cards", label: t("designSystemSampleCards"), icon: SquaresFourIcon },
            ]}
          />
        }
        actions={
          <Button variant="outline" onClick={exportPeople}>
            {t("export")}
          </Button>
        }
        selection={{
          count: selected.size,
          actions: (
            <Button variant="outline" onClick={exportPeople}>
              {t("export")}
            </Button>
          ),
          onClear: () => setSelected(new Set()),
        }}
      />
      {people.length === 0 ? (
        <EmptyState
          inline
          art="search"
          title={t("noResultsLabel")}
          action={
            <Button
              variant="outline"
              onClick={() => {
                clear();
                setQuery("");
              }}
            >
              {t("clearFilters")}
            </Button>
          }
        />
      ) : (
        <ul className={view === "cards" ? "grid gap-3 sm:grid-cols-2" : "divide-y border-y"}>
          {people.map((person) => (
            <li key={person.id}>
              <Label
                className={cn(
                  "flex min-h-12 items-center gap-3 px-2 font-normal",
                  view === "cards" && "rounded-control border",
                )}
              >
                <Checkbox
                  checked={selected.has(person.id)}
                  onCheckedChange={(checked) => {
                    const next = new Set(selected);
                    if (checked) next.add(person.id);
                    else next.delete(person.id);
                    setSelected(next);
                  }}
                />
                <span className="min-w-0 flex-1">{person.name}</span>
                {person.confirmed ? (
                  <span>{t("confirmed")}</span>
                ) : (
                  <StatusBadge tone="warning">{t("designSystemSamplePending")}</StatusBadge>
                )}
              </Label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ToolbarFeedback() {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const [failed, setFailed] = useState(true);
  const [retrying, retry] = useDemoRequest();
  return (
    <div className="w-full">
      <ListToolbar
        search={{ label: t("designSystemSampleSearch"), value: query, onValueChange: setQuery }}
        actions={
          <Button variant="outline" disabled={failed} onClick={() => setFailed(true)}>
            {t("export")}
          </Button>
        }
        feedback={
          failed ? (
            <ContextualError
              message={t("actionFailedGeneric")}
              error={UNAVAILABLE}
              retrying={retrying}
              onRetry={() => retry(() => setFailed(false))}
            />
          ) : undefined
        }
      />
    </div>
  );
}

function ToolbarGuideline({ primary }: { primary?: boolean }) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  return (
    <div className="w-full">
      <ListToolbar
        search={{ label: t("designSystemSampleSearch"), value: query, onValueChange: setQuery }}
        actions={
          <Button variant={primary ? "default" : "outline"}>
            {t(primary ? "designSystemSampleInvite" : "export")}
          </Button>
        }
      />
    </div>
  );
}

export const LIST_TOOLBAR_DOC: ComponentDoc = {
  purpose: "dsDocListToolbarPurpose",
  usage: "dsDocListToolbarUsage",
  accessibility: "dsDocListToolbarA11y",
  preview: (
    <Preview>
      <PeopleList />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="selection">
        <PeopleList initial={["1", "2"]} />
      </MatrixRow>
      <MatrixRow label="feedback">
        <ToolbarFeedback />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("search", "SearchFieldProps", "dsPropListToolbarSearch"),
    prop("filters", "FilterDefinition[]", "dsPropListToolbarFilters"),
    prop("actions", "ReactNode", "dsPropListToolbarActions"),
    prop("scope", "ReactNode", "dsPropListToolbarScope"),
    prop("scopeSelector", "ReactNode", "dsPropListToolbarScopeSelector"),
    prop("selection", "{ count, actions, onClear }", "dsPropListToolbarSelection"),
    prop("feedback", "ReactNode", "dsPropListToolbarFeedback"),
    booleanProp("scrollFilterChips", "dsPropListToolbarScroll"),
  ],
  guidelines: [
    {
      do: { text: "dsDocListToolbarDo1", demo: <ToolbarGuideline /> },
      dont: { text: "dsDocListToolbarDont1", demo: <ToolbarGuideline primary /> },
    },
  ],
  related: ["search-field", "filter-menu", "segmented-control", "range-pager"],
};

function FilterDemo({
  selected = ["Acme", "Globex", "Northwind"],
  scrollChips,
}: {
  selected?: string[];
  scrollChips?: boolean;
}) {
  const [companies, setCompanies] = useState(selected);
  const [status, setStatus] = useState("confirmed");
  const { filters } = useSampleFilters();
  return (
    <FilterMenu
      scrollChips={scrollChips}
      filters={filters.map((filter) =>
        filter.type === "multiple"
          ? { ...filter, value: companies, onChange: setCompanies }
          : { ...filter, value: status, onChange: setStatus },
      )}
    />
  );
}

function ChipPerCategory() {
  const { t } = useLocale();
  return (
    <FilterChip
      label={t("designSystemSampleCompany")}
      values={["Acme", "Globex", "Northwind"]}
      onRemove={() => {}}
    />
  );
}

function ChipPerValue() {
  const { t } = useLocale();
  return (
    <>
      {["Acme", "Globex", "Northwind"].map((company) => (
        <FilterChip
          key={company}
          label={t("designSystemSampleCompany")}
          values={[company]}
          onRemove={() => {}}
        />
      ))}
    </>
  );
}

function ManyControls() {
  const { t } = useLocale();
  return (
    <>
      {(
        ["designSystemSampleCompany", "designSystemSampleStatus", "designSystemSampleRole"] as const
      ).map((label) => (
        <Button key={label} variant="outline">
          {t(label)}
        </Button>
      ))}
    </>
  );
}

function OneFilterButton() {
  const { filters } = useSampleFilters();
  return <FilterMenu filters={filters} />;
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
  variants: (
    <Preview className="block space-y-4">
      <MatrixRow label="value={[1]}">
        <FilterDemo selected={["Acme"]} />
      </MatrixRow>
      <MatrixRow label="value={[1, 2, 3]}">
        <FilterDemo />
      </MatrixRow>
      <MatrixRow label="scrollChips">
        <div className="w-80 max-w-full min-w-0">
          <FilterDemo scrollChips />
        </div>
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("filters", "FilterDefinition[]", "dsPropFilterMenuFilters"),
    requiredProp("filters[].id", "string", "dsPropFilterMenuId"),
    requiredProp("filters[].label", "string", "dsPropFilterMenuLabel"),
    requiredProp("filters[].icon", "Icon", "dsPropFilterMenuIcon"),
    requiredProp("filters[].type", '"single" | "multiple"', "dsPropFilterMenuType"),
    requiredProp("filters[].value", "string | string[]", "dsPropFilterMenuValue"),
    requiredProp("filters[].onChange", "(value) => void", "dsPropOnChange"),
    prop("filters[].resetValue", "string", "dsPropFilterMenuReset"),
    requiredProp(
      "filters[].options",
      "{ value, label, tone?, color?, count? }[]",
      "dsPropFilterMenuOptions",
    ),
    booleanProp("scrollChips", "dsPropFilterMenuScroll"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocFilterMenuDo1", demo: <OneFilterButton /> },
      dont: { text: "dsDocFilterMenuDont1", demo: <ManyControls /> },
    },
    {
      do: { text: "dsDocFilterMenuDo2", demo: <ChipPerCategory /> },
      dont: { text: "dsDocFilterMenuDont2", demo: <ChipPerValue /> },
    },
  ],
  related: ["list-toolbar", "search-field", "empty-state"],
};

function PagerDemo({
  start = 25,
  pageSize = 25,
  total = 120,
}: {
  start?: number;
  pageSize?: number;
  total?: number;
}) {
  const [offset, setOffset] = useState(start);
  return (
    <div className="w-full">
      <RangePager offset={offset} pageSize={pageSize} total={total} onOffsetChange={setOffset} />
    </div>
  );
}

function DeadArrows() {
  const { t } = useLocale();
  return (
    <>
      <Button variant="outline" disabled>
        {t("previous")}
      </Button>
      <Button variant="outline" disabled>
        {t("next")}
      </Button>
    </>
  );
}

function ArrowsOnly() {
  const { t } = useLocale();
  return (
    <>
      <span className="type-meta tabular-nums">
        {t("rangeOfTotal", { start: 751, end: 800, total: 2339 })}
      </span>
      <Button variant="outline">{t("previous")}</Button>
      <Button variant="outline">{t("next")}</Button>
    </>
  );
}

function LastPage({ steady = false }: { steady?: boolean }) {
  return (
    <div className="w-full">
      <ul className={cn("divide-y text-sm", steady && "min-h-40")}>
        {SAMPLE_PEOPLE.slice(0, 2).map((person) => (
          <li key={person.name} className="py-2">
            {person.name}
          </li>
        ))}
      </ul>
      <RangePager offset={50} pageSize={25} total={52} onOffsetChange={() => undefined} />
    </div>
  );
}

export const RANGE_PAGER_DOC: ComponentDoc = {
  purpose: "dsDocRangePagerPurpose",
  usage: "dsDocRangePagerUsage",
  accessibility: "dsDocRangePagerA11y",
  preview: (
    <Preview>
      <PagerDemo />
    </Preview>
  ),
  playground: ({ pageSize, total }) => (
    <PagerDemo
      key={`${pageSize}-${total}`}
      start={0}
      pageSize={Number(pageSize)}
      total={Number(total)}
    />
  ),
  states: (
    <Preview className="block space-y-6">
      <MatrixRow label={"offset={0}"}>
        <PagerDemo start={0} />
      </MatrixRow>
      <MatrixRow label={"offset={100}"}>
        <PagerDemo start={100} />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("offset", "number", "dsPropRangePagerOffset"),
    {
      ...requiredProp("pageSize", "number", "dsPropRangePagerPageSize"),
      values: ["25", "50", "100"],
    },
    {
      ...requiredProp("total", "number", "dsPropRangePagerTotal"),
      values: ["120", "60", "18"],
    },
    requiredProp("onOffsetChange", "(offset: number) => void", "dsPropRangePagerChange"),
  ],
  guidelines: [
    {
      rule: "dsRulePagerSteady",
      why: "dsRulePagerSteadyWhy",
      do: { text: "dsRulePagerSteadyDo", demo: <LastPage steady /> },
      dont: { text: "dsRulePagerSteadyDont", demo: <LastPage /> },
    },
    {
      rule: "dsRulePagerJump",
      why: "dsRulePagerJumpWhy",
      do: { text: "dsRulePagerJumpDo", demo: <PagerDemo start={750} pageSize={50} total={2339} /> },
      dont: { text: "dsRulePagerJumpDont", demo: <ArrowsOnly /> },
    },
    {
      rule: "dsRulePagerShort",
      do: { text: "dsDocRangePagerDo1", demo: <PagerDemo /> },
      dont: { text: "dsDocRangePagerDont1", demo: <DeadArrows /> },
    },
  ],
  related: ["list-toolbar", "filter-menu"],
};
