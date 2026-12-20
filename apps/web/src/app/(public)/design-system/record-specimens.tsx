"use client";

import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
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
import {
  AnnotatedSection,
  SettingsNav,
  SettingsSections,
} from "@/components/common/settings-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { designSystemHref, SAMPLE_PEOPLE } from "./samples";

type RecordView = "overview" | "activity";

/** T2 Record: one state beside the title, key facts, views, and properties edited in place. */
export function RecordSpecimen() {
  const { t, language } = useLocale();
  const person = SAMPLE_PEOPLE[0];
  const [view, setView] = useState<RecordView>("overview");
  const [status, setStatus] = useState<string | null>("confirmed");
  const [team, setTeam] = useState<string | null>("Open Campus");
  const [notes, setNotes] = useState<string | null>(null);
  const joined = new Intl.DateTimeFormat(language, { dateStyle: "medium" });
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
            title={person.name}
            titleState={
              <StatusBadge tone={status === "confirmed" ? "success" : "warning"}>
                {t(status === "confirmed" ? "confirmed" : "waiting")}
              </StatusBadge>
            }
            meta={
              <KeyFacts>
                <span key="email">{person.email}</span>
                <span key="role">{person.role}</span>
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
          <PropertyList title={t("designSystemSampleProperties")}>
            <SelectProperty
              label={t("statusColumn")}
              value={status}
              options={[
                { value: "confirmed", label: t("confirmed") },
                { value: "waiting", label: t("waiting") },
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
            <Property label={t("email")}>{person.email}</Property>
            <Property label={t("colRole")}>{person.role}</Property>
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
                href={designSystemHref("record")}
                title={team ?? "Open Campus"}
                subtitle="Best Use of AI"
                trailing={<StatusBadge tone="success">{t("confirmed")}</StatusBadge>}
              />
              <PageRow href={designSystemHref("record")} title="LocalLens" subtitle="Hardware" />
            </RowList>
          </PageSection>
        </TabsContent>
        <TabsContent value="activity">
          <EmptyState title={t("designSystemSampleNoActivity")} />
        </TabsContent>
      </RecordLayout>
    </Tabs>
  );
}

const SETTINGS_SECTIONS = [
  { id: "event", label: "eventTitle" },
  { id: "venue", label: "venueSectionTitle" },
] as const satisfies readonly { id: string; label: MessageKey }[];

/** T4 Settings: sections beside their fields; the save bar appears only while there are changes. */
export function SettingsSpecimen() {
  const { t } = useLocale();
  const requested = useSearchParams().get("section");
  const section = SETTINGS_SECTIONS.find((item) => item.id === requested) ?? SETTINGS_SECTIONS[0];
  const failId = useId();
  const [formKey, setFormKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [fail, setFail] = useState(false);
  const [failed, setFailed] = useState(false);
  const discard = () => {
    setFormKey((key) => key + 1);
    setDirty(false);
    setFailed(false);
  };
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    window.setTimeout(() => {
      setPending(false);
      setFailed(fail);
      if (fail) return;
      setDirty(false);
      toast.success(t("surfacePreviewSaved"));
    }, 650);
  };
  return (
    <div className="space-y-(--page-section-gap)">
      <PageHeader headingLevel={2} reserveNavigation={false} title={t("eventSettings")} />
      <div className="grid min-w-0 gap-8 lg:grid-cols-[13.75rem_minmax(0,1fr)]">
        <SettingsNav
          label={t("sections")}
          current={section.id}
          className="lg:sticky lg:top-6 lg:self-start"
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
        <div className="@container/settings min-w-0 max-w-200 space-y-6">
          <form key={formKey} onChange={() => setDirty(true)} onSubmit={save}>
            <FormRowsVariant value="settings">
              <h3 className="mb-6 flex min-h-8 items-center text-base font-semibold">
                {t(section.label)}
              </h3>
              <SettingsSections>
                {section.id === "event" ? (
                  <>
                    <AnnotatedSection title={t("surfaceIdentity")}>
                      <Field id="ds-name" label="name" value="HackUDC 2027" />
                      <Field id="ds-tagline" label="taglineLabel" value={t("surfaceTagline")} />
                    </AnnotatedSection>
                    <AnnotatedSection title={t("scheduleSectionTitle")}>
                      <Field
                        id="ds-starts"
                        label="eventStartsLabel"
                        type="datetime-local"
                        value="2027-02-26T16:00"
                      />
                      <Field
                        id="ds-ends"
                        label="eventEndsLabel"
                        type="datetime-local"
                        value="2027-02-28T18:00"
                      />
                    </AnnotatedSection>
                  </>
                ) : (
                  <AnnotatedSection title={t("venueSectionTitle")}>
                    <Field
                      id="ds-venue"
                      label="venueNameLabel"
                      value="Facultade de Informática da Coruña"
                    />
                    <Field id="ds-lat" label="venueLatitudeLabel" value="43.3328" />
                    <Field id="ds-lng" label="venueLongitudeLabel" value="-8.4109" />
                  </AnnotatedSection>
                )}
              </SettingsSections>
            </FormRowsVariant>
            {failed && <ContextualError message={t("surfacePreviewFailed")} className="mt-6" />}
            <ContextualSaveBar dirty={dirty} pending={pending} onDiscard={discard} />
          </form>
          <div className="flex items-center gap-2 border-t pt-6">
            <Checkbox
              id={failId}
              checked={fail}
              onCheckedChange={(checked) => setFail(checked === true)}
            />
            <Label htmlFor={failId} className="font-normal">
              {t("surfaceSimulateError")}
            </Label>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  type = "text",
}: {
  id: string;
  label: MessageKey;
  value: string;
  type?: React.ComponentProps<typeof Input>["type"];
}) {
  const { t } = useLocale();
  return (
    <FieldRow id={id} label={t(label)}>
      <Input id={id} type={type} defaultValue={value} className="w-full" />
    </FieldRow>
  );
}
