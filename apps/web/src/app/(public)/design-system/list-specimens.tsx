"use client";

import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UserIcon } from "@phosphor-icons/react/dist/csr/User";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { DataTable } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { PageHeader } from "@/components/common/page-header";
import { PageRow } from "@/components/common/page-section";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n";
import { matchesSearch } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import { useDemoRows } from "./demo-rows";
import { EditorField, EditorPreview } from "./overlay-demos";
import { PersonStatus, usePersonColumns } from "./people-demo";
import { RequestsDemo } from "./requests-demo";
import {
  designSystemHref,
  SAMPLE_PEOPLE,
  SAMPLE_REQUESTS,
  SAMPLE_ROLE_LABELS,
  type SamplePerson,
  type SampleRequest,
} from "./samples";

type Subset = "all" | "confirmed" | "waiting";

const SUBSET_LABELS = {
  all: "designSystemSampleAll",
  confirmed: "confirmed",
  waiting: "designSystemSampleWaiting",
} as const;

const inSubset = (subset: Subset) => (person: SamplePerson) =>
  subset === "all" || person.confirmed === (subset === "confirmed");

export function IndexSpecimen() {
  const { t } = useLocale();
  const requested = useSearchParams().get("subset");
  const [subset, setSubset] = useState<Subset>(requested === "confirmed" ? requested : "all");
  const [query, setQuery] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [editing, setEditing] = useState<SamplePerson | "new" | null>(null);
  const { rows: people, setRows, remove, update } = useDemoRows(SAMPLE_PEOPLE);
  const rows = people
    .filter(inSubset(subset))
    .filter(
      (person) =>
        matchesSearch(`${person.name} ${person.email}`, query) &&
        (roles.length === 0 || roles.includes(person.role)),
    );
  const columns = usePersonColumns();
  const count = (value: Subset) => people.filter(inSubset(value)).length;
  return (
    <Tabs value={subset} onValueChange={(value) => setSubset(value as Subset)}>
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("designSystemSamplePeople")}
        count={people.length}
        primaryAction={
          <Button onClick={() => setEditing("new")}>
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
              label: t(SUBSET_LABELS[value]),
              count: count(value),
            }))}
          />
        }
      />
      <TabsContent value={subset} className="space-y-(--space-within-section)">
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
                label: t(SAMPLE_ROLE_LABELS[role]),
              })),
              value: roles,
              onChange: setRoles,
            },
          ]}
        />
        <DataTable
          label={t("designSystemSamplePeople")}
          columns={columns}
          empty={{ title: t("designSystemSampleEmpty"), art: "contacts" }}
          data={rows}
          getRowId={(person) => person.id}
          getRowHref={(person) => designSystemHref("record", `&person=${person.id}`)}
          hideConstantColumns
          renderMobileRow={(person) => (
            <PageRow
              href={designSystemHref("record", `&person=${person.id}`)}
              title={person.name}
              subtitle={person.email}
              status={<PersonStatus confirmed={person.confirmed} />}
            />
          )}
          rowName={(person) => person.name}
          rowActions={(person) => [
            {
              id: "edit",
              label: t("designSystemSampleEdit"),
              icon: <PencilSimpleIcon aria-hidden="true" />,
              onSelect: () => setEditing(person),
            },
            {
              id: "remove",
              label: t("remove"),
              icon: <TrashIcon aria-hidden="true" />,
              destructive: true,
              onSelect: () => remove([person.id]),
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
      <PersonEditor
        person={editing === "new" ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
        onSave={(change) =>
          editing === "new"
            ? setRows((current) => [
                {
                  ...change,
                  id: `new-${current.length}`,
                  confirmed: false,
                  joined: new Date().toISOString(),
                },
                ...current,
              ])
            : editing && update(editing.id, change)
        }
      />
    </Tabs>
  );
}

export function PersonEditor({
  person,
  open,
  onClose,
  onSave,
}: {
  person: SamplePerson | null;
  open: boolean;
  onClose: () => void;
  onSave: (change: Pick<SamplePerson, "name" | "email" | "role">) => void;
}) {
  const { t } = useLocale();
  const roleId = useId();
  return (
    <EditorPreview
      open={open}
      onOpenChange={onClose}
      title={t(person ? "designSystemSampleEditPerson" : "designSystemSampleInvitePerson")}
      onSave={(data) =>
        onSave({
          name: String(data.get("name")),
          email: String(data.get("email")),
          role: String(data.get("role")),
        })
      }
    >
      <EditorField name="name" label="name" value={person?.name} required />
      <EditorField name="email" label="email" type="email" value={person?.email} required />
      <div className="space-y-2">
        <Label htmlFor={roleId}>{t("colRole")}</Label>
        <Select name="role" defaultValue={person?.role ?? "Participant"}>
          <SelectTrigger id={roleId} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(SAMPLE_ROLE_LABELS).map(([role, label]) => (
              <SelectItem key={role} value={role}>
                {t(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </EditorPreview>
  );
}

export function InboxSpecimen() {
  const { t } = useLocale();
  const [resolved, setResolved] = useState<string[]>([]);
  const open = SAMPLE_REQUESTS.filter((request) => !resolved.includes(request.id));
  const reopen = (id: string) => setResolved((current) => current.filter((other) => other !== id));
  const resolve = (request: SampleRequest) => {
    setResolved((current) => [...current, request.id]);
    toast.success(t("designSystemSampleResolved"), { undo: () => reopen(request.id) });
  };
  return (
    <div className="space-y-(--space-within-section)">
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("helpDeskTitle")}
        count={open.length}
      />
      <RequestsDemo
        storageKey="design-system-inbox"
        source={SAMPLE_REQUESTS}
        open={open}
        status={(request) =>
          resolved.includes(request.id) && (
            <StatusBadge tone="success">{t("helpDeskResolved")}</StatusBadge>
          )
        }
        actions={(request, hold) =>
          resolved.includes(request.id) ? (
            <Button variant="outline" onClick={() => reopen(request.id)}>
              {t("editionReopen")}
            </Button>
          ) : (
            <Button
              onClick={() => {
                hold();
                resolve(request);
              }}
            >
              {t("designSystemSampleResolve")}
            </Button>
          )
        }
      />
    </div>
  );
}
