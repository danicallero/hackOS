"use client";

import { dateFormat } from "@hackos/shared/intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EmptyState } from "@/components/common/empty-state";
import { FieldRow, FormRowsVariant } from "@/components/common/form-rows";
import { PageHeader } from "@/components/common/page-header";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import {
  Property,
  PropertyList,
  SelectProperty,
  TextProperty,
} from "@/components/common/property-list";
import { KeyFacts, RecordLayout } from "@/components/common/record-layout";
import { AnnotatedSection, SettingsNav } from "@/components/common/settings-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { confirmDiscardUnsavedChanges } from "@/hooks/use-unsaved-changes-guard";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { designSystemHref, SAMPLE_PEOPLE, SAMPLE_ROLE_LABELS } from "./samples";

type RecordView = "overview" | "activity";

export function RecordSpecimen() {
  const { t, language } = useLocale();
  const requested = useSearchParams().get("person");
  const person = SAMPLE_PEOPLE.find((item) => item.id === requested) ?? SAMPLE_PEOPLE[0];
  const [view, setView] = useState<RecordView>("overview");
  const [name, setName] = useState(person.name);
  const [status, setStatus] = useState<string | null>(person.confirmed ? "confirmed" : "waiting");
  const [email, setEmail] = useState(person.email);
  const [team, setTeam] = useState<string | null>("Open Campus");
  const [notes, setNotes] = useState<string | null>(null);
  const joined = dateFormat(language, { dateStyle: "medium" });
  return (
    <Tabs value={view} onValueChange={(value) => setView(value as RecordView)}>
      <RecordLayout
        header={
          <PageHeader
            headingLevel={2}
            reserveNavigation={false}
            context={
              <BackLink href={designSystemHref("index")} label={t("designSystemSamplePeople")} />
            }
            title={name}
            state={
              status === "confirmed" ? undefined : (
                <StatusBadge tone="warning">{t("designSystemSampleWaiting")}</StatusBadge>
              )
            }
            meta={
              <KeyFacts>
                {status === "confirmed" && <span key="status">{t("confirmed")}</span>}
                <span key="email">{email}</span>
                <span key="role">{t(SAMPLE_ROLE_LABELS[person.role])}</span>
              </KeyFacts>
            }
          />
        }
        views={
          <UnderlineNav
            label={person.name}
            value={view}
            onValueChange={setView}
            items={[
              { value: "overview", label: t("designSystemSampleOverview") },
              { value: "activity", label: t("activity") },
            ]}
          />
        }
        aside={
          <PropertyList title={t("propertiesTitle")}>
            <TextProperty
              label={t("name")}
              value={name}
              required
              onSave={async (next) => setName(next)}
            />
            <TextProperty
              label={t("email")}
              value={email}
              required
              onSave={async (next) => setEmail(next)}
            />
            <SelectProperty
              label={t("statusColumn")}
              value={status}
              options={[
                { value: "confirmed", label: t("confirmed") },
                { value: "waiting", label: t("designSystemSampleWaiting") },
              ]}
              onSave={async (next) => setStatus(next)}
            />
            <TextProperty
              label={t("designSystemSampleTeam")}
              value={team}
              onSave={async (next) => setTeam(next)}
            />
            <TextProperty
              label={t("staffNotesLabel")}
              value={notes}
              multiline
              onSave={async (next) => setNotes(next)}
            />
            <Property label={t("designSystemSampleJoined")}>
              {joined.format(new Date(person.joined))}
            </Property>
          </PropertyList>
        }
      >
        <TabsContent value="overview">
          <PageSection prominent title={t("projects")}>
            <RowList>
              <PageRow
                href={null}
                title={team ?? "Open Campus"}
                subtitle="Best Use of AI"
                status={<span className="text-sm">{t("confirmed")}</span>}
              />
              <PageRow href={null} title="LocalLens" subtitle="Hardware" />
            </RowList>
          </PageSection>
        </TabsContent>
        <TabsContent value="activity">
          <EmptyState art="clock" title={t("designSystemSampleNoActivity")} />
        </TabsContent>
      </RecordLayout>
    </Tabs>
  );
}

interface SettingsField {
  id: string;
  label: MessageKey;
  value: string | { copy: MessageKey };
  date?: boolean;
}

interface SettingsSection {
  id: string;
  label: MessageKey;
  groups: readonly { title: MessageKey; fields: readonly SettingsField[] }[];
}

const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    id: "event",
    label: "eventTitle",
    groups: [
      {
        title: "surfaceIdentity",
        fields: [
          { id: "name", label: "name", value: "HackUDC 2027" },
          { id: "tagline", label: "taglineLabel", value: { copy: "surfaceTagline" } },
        ],
      },
      {
        title: "scheduleSectionTitle",
        fields: [
          { id: "starts", label: "eventStartsLabel", value: "2027-02-26T16:00", date: true },
          { id: "ends", label: "eventEndsLabel", value: "2027-02-28T18:00", date: true },
        ],
      },
    ],
  },
  {
    id: "venue",
    label: "venueSectionTitle",
    groups: [
      {
        title: "venueSectionTitle",
        fields: [
          {
            id: "venue",
            label: "venueNameLabel",
            value: "Facultade de Informática da Coruña",
          },
          { id: "latitude", label: "venueLatitudeLabel", value: "43.3328" },
          { id: "longitude", label: "venueLongitudeLabel", value: "-8.4109" },
        ],
      },
    ],
  },
];

type Values = Record<string, string>;

export function SettingsSpecimen() {
  const { t } = useLocale();
  const router = useRouter();
  const requested = useSearchParams().get("section");
  const section = SETTINGS_SECTIONS.find((item) => item.id === requested) ?? SETTINGS_SECTIONS[0];
  const [saved, setSaved] = useState<Values>(() =>
    Object.fromEntries(
      SETTINGS_SECTIONS.flatMap((item) => item.groups)
        .flatMap((group) => group.fields)
        .map(({ id, value }) => [id, typeof value === "string" ? value : t(value.copy)]),
    ),
  );
  const [values, setValues] = useState(saved);
  const dirty = Object.keys(saved).some((id) => saved[id] !== values[id]);
  const leave = async (event: React.MouseEvent) => {
    const link = (event.target as Element).closest("a");
    if (!dirty || !link || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    if (!(await confirmDiscardUnsavedChanges(true))) return;
    setValues(saved);
    router.push(`${link.pathname}${link.search}`);
  };
  return (
    <div data-app-main="" className="space-y-(--space-within-section)">
      <PageHeader headingLevel={2} reserveNavigation={false} title={t("eventSettings")} />
      <div className="grid min-w-0 gap-x-(--column-gap) gap-y-(--space-within-section) lg:grid-cols-[13.75rem_minmax(0,1fr)]">
        <div onClickCapture={leave} className="lg:sticky lg:top-6 lg:self-start">
          <SettingsNav
            label={t("sections")}
            current={section.id}
            groups={[
              {
                id: "general",
                items: SETTINGS_SECTIONS.map((item) => ({
                  id: item.id,
                  label: t(item.label),
                  href: designSystemHref("settings", `&section=${item.id}`),
                })),
              },
            ]}
          />
        </div>
        <SettingsForm
          key={section.id}
          section={section}
          values={values}
          dirty={dirty}
          onChange={(id, value) => setValues((current) => ({ ...current, [id]: value }))}
          onDiscard={() => setValues(saved)}
          onSaved={() => setSaved(values)}
        />
      </div>
    </div>
  );
}

function SettingsForm({
  section,
  values,
  dirty,
  onChange,
  onDiscard,
  onSaved,
}: {
  section: SettingsSection;
  values: Values;
  dirty: boolean;
  onChange: (id: string, value: string) => void;
  onDiscard: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const formId = useId();
  const [pending, setPending] = useState(false);
  const [fail, setFail] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    window.setTimeout(() => {
      setPending(false);
      setFailed(fail);
      if (fail) return;
      onSaved();
      toast.success(t("surfacePreviewSaved"));
    }, 650);
  };
  return (
    <div className="@container/settings min-w-0 max-w-200 space-y-6">
      <form noValidate onSubmit={save}>
        <FormRowsVariant value="settings">
          <h3 className="type-section-title mb-6 lg:sr-only">{t(section.label)}</h3>
          <fieldset disabled={pending} className="space-y-(--space-within-section)">
            {section.groups.map((group) => (
              <AnnotatedSection
                key={group.title}
                title={group.title === section.label ? undefined : t(group.title)}
              >
                {group.fields.map((field) => {
                  const id = `${formId}-${field.id}`;
                  return (
                    <FieldRow key={field.id} id={id} label={t(field.label)}>
                      {field.date ? (
                        <DateTimeInput
                          id={id}
                          value={values[field.id]}
                          onChange={(value) => onChange(field.id, value)}
                        />
                      ) : (
                        <Input
                          id={id}
                          value={values[field.id]}
                          onChange={(event) => onChange(field.id, event.target.value)}
                          className="w-full"
                        />
                      )}
                    </FieldRow>
                  );
                })}
              </AnnotatedSection>
            ))}
          </fieldset>
        </FormRowsVariant>
        {failed && <ContextualError message={t("surfacePreviewFailed")} className="mt-6" />}
        <ContextualSaveBar
          dirty={dirty}
          pending={pending}
          onDiscard={() => {
            onDiscard();
            setFailed(false);
          }}
        />
      </form>
      <div className="flex items-center gap-2 border-t pt-6">
        <Checkbox
          id={`${formId}-fail`}
          checked={fail}
          onCheckedChange={(checked) => setFail(checked === true)}
        />
        <Label htmlFor={`${formId}-fail`} className="font-normal">
          {t("surfaceSimulateError")}
        </Label>
      </div>
    </div>
  );
}
