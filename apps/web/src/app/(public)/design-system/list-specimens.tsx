"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { useState } from "react";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageRow } from "@/components/common/page-section";
import { KeyFacts } from "@/components/common/record-layout";
import { SplitView } from "@/components/common/split-view";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import { matchesSearch } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import { EditorPreview } from "./overlay-demos";
import {
  designSystemHref,
  SAMPLE_PEOPLE,
  SAMPLE_REQUESTS,
  type SamplePerson,
  type SampleRequest,
} from "./samples";

type Subset = "all" | "confirmed" | "waiting";

const inSubset = (subset: Subset) => (person: SamplePerson) =>
  subset === "all" || person.confirmed === (subset === "confirmed");

/** T1 Index: with no view row above, saved subsets are views; search and filters sit in the toolbar, rows open the record. */
export function IndexSpecimen() {
  const { t, language } = useLocale();
  const [subset, setSubset] = useState<Subset>("all");
  const [query, setQuery] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const joined = new Intl.DateTimeFormat(language, { day: "numeric", month: "short" });
  const rows = SAMPLE_PEOPLE.filter(inSubset(subset)).filter(
    (person) =>
      matchesSearch(`${person.name} ${person.email}`, query) &&
      (roles.length === 0 || roles.includes(person.role)),
  );
  const columns: Column<SamplePerson>[] = [
    {
      id: "name",
      header: t("name"),
      sortValue: (person) => person.name,
      cell: (person) => (
        <>
          <span className="block truncate font-medium">{person.name}</span>
          <span {...ROW_META}>{person.email}</span>
        </>
      ),
    },
    {
      id: "role",
      header: t("colRole"),
      sortValue: (person) => person.role,
      attribute: (person) => person.role,
      cell: (person) => person.role,
    },
    {
      id: "status",
      header: t("statusColumn"),
      attribute: (person) => person.confirmed,
      cell: (person) => <PersonStatus confirmed={person.confirmed} />,
    },
    {
      id: "joined",
      header: t("designSystemSampleJoined"),
      align: "right",
      sortValue: (person) => person.joined,
      cell: (person) => (
        <span className="tabular-nums">{joined.format(new Date(person.joined))}</span>
      ),
    },
  ];
  const count = (value: Subset) => SAMPLE_PEOPLE.filter(inSubset(value)).length;
  return (
    <Tabs value={subset} onValueChange={(value) => setSubset(value as Subset)}>
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("designSystemSamplePeople")}
        count={SAMPLE_PEOPLE.length}
        primaryAction={
          <Button onClick={() => setEditorOpen(true)}>
            <UserPlusIcon aria-hidden="true" />
            {t("designSystemSampleInvite")}
          </Button>
        }
        nav={
          <UnderlineNav
            label={t("designSystemSamplePeople")}
            value={subset}
            onValueChange={setSubset}
            items={(["all", "confirmed", "waiting"] as const).map((value) => ({
              value,
              label: t(value === "all" ? "designSystemSampleAll" : value),
              count: count(value),
            }))}
          />
        }
      />
      <TabsContent value={subset}>
        <ListToolbar
          search={{ label: t("designSystemSampleSearch"), value: query, onValueChange: setQuery }}
          filters={[
            {
              id: "role",
              type: "multiple",
              label: t("colRole"),
              icon: UserIcon,
              options: [...new Set(SAMPLE_PEOPLE.map((person) => person.role))].map((role) => ({
                value: role,
                label: role,
              })),
              value: roles,
              onChange: setRoles,
            },
          ]}
        />
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(person) => person.id}
          getRowHref={() => designSystemHref("record")}
          hideConstantColumns
          renderMobileRow={(person) => (
            <PageRow
              href={designSystemHref("record")}
              title={person.name}
              subtitle={person.email}
              trailing={<PersonStatus confirmed={person.confirmed} />}
            />
          )}
          rowActions={() => [
            {
              id: "edit",
              label: t("designSystemSampleEdit"),
              icon: <PencilSimpleIcon aria-hidden="true" />,
              onSelect: () => setEditorOpen(true),
            },
            {
              id: "remove",
              label: t("remove"),
              icon: <TrashIcon aria-hidden="true" />,
              destructive: true,
              onSelect: () => toast.info(t("surfaceDecisionHelp")),
            },
          ]}
          filteredEmpty={{
            active: Boolean(query.trim()) || roles.length > 0,
            onClear: () => {
              setQuery("");
              setRoles([]);
            },
          }}
        />
      </TabsContent>
      <EditorPreview open={editorOpen} onOpenChange={setEditorOpen} />
    </Tabs>
  );
}

/** T3 Inbox: the list beside the open item; the first one opens on arrival. */
export function InboxSpecimen() {
  const { t, language } = useLocale();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [resolved, setResolved] = useState<string[]>([]);
  const ago = new Intl.RelativeTimeFormat(language, { numeric: "auto", style: "short" });
  const open = SAMPLE_REQUESTS.filter((request) => !resolved.includes(request.id));
  const items = open.filter((request) =>
    matchesSearch(`${request.title} ${request.author} ${request.topic}`, query),
  );
  const resolve = (request: SampleRequest) => {
    setResolved((current) => [...current, request.id]);
    toast.success(t("designSystemSampleResolved"), {
      action: {
        label: t("undo"),
        onClick: () => setResolved((current) => current.filter((id) => id !== request.id)),
      },
    });
  };
  return (
    <div className="space-y-(--page-section-gap)">
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("helpDeskTitle")}
        count={open.length}
      />
      <SplitView
        label={t("designSystemSampleRequests")}
        storageKey="design-system-inbox"
        items={items}
        getKey={(request) => request.id}
        selectedKey={selected}
        onSelectedKeyChange={setSelected}
        toolbar={
          <ListToolbar
            search={{
              label: t("designSystemSampleSearchRequests"),
              value: query,
              onValueChange: setQuery,
            }}
          />
        }
        empty={
          query.trim() ? (
            <EmptyState
              inline
              title={t("noResultsLabel")}
              action={
                <Button variant="outline" onClick={() => setQuery("")}>
                  {t("clearSearch")}
                </Button>
              }
            />
          ) : (
            <EmptyState title={t("designSystemSampleInboxEmpty")} />
          )
        }
        renderItem={(request) => (
          <span className="flex min-w-0 flex-col gap-1">
            <span className="truncate text-sm font-medium">{request.title}</span>
            <span className="text-muted-foreground flex flex-wrap gap-x-3 text-meta">
              <span>{request.author}</span>
              <span className="tabular-nums">{ago.format(-request.minutesAgo, "minute")}</span>
            </span>
          </span>
        )}
        renderDetail={(request) => (
          <div className="space-y-(--page-section-gap)">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h3 className="type-section-title wrap-anywhere">{request.title}</h3>
                <KeyFacts>
                  <span key="author">{request.author}</span>
                  <span key="topic">{request.topic}</span>
                  <span key="age" className="tabular-nums">
                    {ago.format(-request.minutesAgo, "minute")}
                  </span>
                </KeyFacts>
              </div>
              <Button onClick={() => resolve(request)}>{t("designSystemSampleResolve")}</Button>
            </header>
            <p className="max-w-prose text-sm text-pretty">{request.body}</p>
          </div>
        )}
      />
    </div>
  );
}

function PersonStatus({ confirmed }: { confirmed: boolean }) {
  const { t } = useLocale();
  return (
    <StatusBadge tone={confirmed ? "success" : "warning"}>
      {t(confirmed ? "confirmed" : "waiting")}
    </StatusBadge>
  );
}
