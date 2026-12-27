"use client";

import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { ListChecksIcon } from "@phosphor-icons/react/dist/csr/ListChecks";
import { LockSimpleIcon } from "@phosphor-icons/react/dist/csr/LockSimple";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { type ReactNode, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { DisclosureButton } from "@/components/common/disclosure-button";
import { BackRow, PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import {
  LimitedList,
  LimitedSection,
  PageRow,
  PageSection,
  RowList,
} from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { CountFacts, KeyFacts } from "@/components/common/record-layout";
import { ShellBanner } from "@/components/common/shell-banner";
import { StatusBadge } from "@/components/common/status-badge";
import { UnderlineNav } from "@/components/common/underline-nav";
import { UserAvatar } from "@/components/common/user-avatar";
import { RoomStatus } from "@/components/queue/room-status";
import { ALERT_ACTION, AlertAction } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LinkButton } from "@/components/ui/link-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Surface } from "@/components/ui/surface";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { exportCsv } from "@/lib/csv";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { booleanProp, type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";
import { SURFACE_PADDINGS, union } from "./doc-props";
import { COUNTDOWN_RULE } from "./docs-feedback";
import { StatusPlacement } from "./docs-status";
import { PersonEditor } from "./list-specimens";
import { designSystemHref, SAMPLE_PEOPLE, SAMPLE_ROLE_LABELS } from "./samples";

const [ADA] = SAMPLE_PEOPLE;

function InviteButton({ onInvite }: { onInvite?: () => void }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlusIcon aria-hidden="true" />
        {t("designSystemSampleInvite")}
      </Button>
      <PersonEditor
        person={null}
        open={open}
        onClose={() => setOpen(false)}
        onSave={() => onInvite?.()}
      />
    </>
  );
}

function ExportButton() {
  const { t } = useLocale();
  return (
    <Button
      variant="outline"
      onClick={() =>
        exportCsv("people.csv", [
          [t("name"), t("email")],
          ...SAMPLE_PEOPLE.map((person) => [person.name, person.email]),
        ])
      }
    >
      <DownloadSimpleIcon aria-hidden="true" />
      {t("export")}
    </Button>
  );
}

function EditButton({
  person,
  onSave,
}: Pick<React.ComponentProps<typeof PersonEditor>, "person" | "onSave">) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <PencilSimpleIcon aria-hidden="true" />
        {t("designSystemSampleEdit")}
      </Button>
      <PersonEditor person={person} open={open} onClose={() => setOpen(false)} onSave={onSave} />
    </>
  );
}

function ListHeader({
  count = true,
  description = false,
}: {
  count?: boolean;
  description?: boolean;
}) {
  const { t } = useLocale();
  const [people, setPeople] = useState(SAMPLE_PEOPLE.length);
  return (
    <PageHeader
      headingLevel={2}
      reserveNavigation={false}
      title={t("designSystemSamplePeople")}
      count={count ? people : undefined}
      description={description ? t("designSystemSamplePolicy") : undefined}
      secondaryActions={<ExportButton />}
      primaryAction={<InviteButton onInvite={() => setPeople((total) => total + 1)} />}
    />
  );
}

function RecordHeader() {
  const { t } = useLocale();
  const [person, setPerson] = useState(ADA);
  return (
    <PageHeader
      headingLevel={2}
      reserveNavigation={false}
      context={<BackLink href={designSystemHref("index")} label={t("designSystemSamplePeople")} />}
      leading={
        <UserAvatar
          name={person.name}
          userId={person.id}
          image={null}
          decorative
          className="size-header-mark"
        />
      }
      title={person.name}
      state={<StatusBadge tone="success">{t("confirmed")}</StatusBadge>}
      meta={
        <KeyFacts>
          <span key="email">{person.email}</span>
          <span key="role">{t(SAMPLE_ROLE_LABELS[person.role])}</span>
        </KeyFacts>
      }
      secondaryActions={
        <EditButton
          person={person}
          onSave={(change) => setPerson((current) => ({ ...current, ...change }))}
        />
      }
    />
  );
}

function ControlHeader() {
  const { t } = useLocale();
  return (
    <PageHeader
      headingLevel={2}
      reserveNavigation={false}
      title={t("columnRoom")}
      titleControl={
        <Select defaultValue="1">
          <SelectTrigger aria-label={t("columnRoom")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {["1", "2"].map((room) => (
              <SelectItem key={room} value={room}>
                {`Aula ${room}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}

function ViewsHeader() {
  const { t } = useLocale();
  const [view, setView] = useState("event");
  const views = [
    { value: "event", label: t("eventTitle"), text: t("surfaceTagline") },
    { value: "venue", label: t("venueSectionTitle"), text: "Facultad de Informática" },
  ];
  return (
    <Tabs value={view} onValueChange={setView}>
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("eventSettings")}
        narrowTitle={views.find((item) => item.value === view)?.label}
        nav={
          <UnderlineNav
            label={t("eventSettings")}
            value={view}
            onValueChange={setView}
            items={views}
          />
        }
      />
      {views.map(({ value, text }) => (
        <TabsContent key={value} value={value} className="text-sm">
          {text}
        </TabsContent>
      ))}
    </Tabs>
  );
}

function BackRowDemo() {
  const { t } = useLocale();
  return (
    <BackRow>
      <BackLink href={designSystemHref("index")} label={t("designSystemSamplePeople")} />
    </BackRow>
  );
}

function PageHeaderVariants() {
  const variants = [
    { name: "description", header: <ListHeader description /> },
    { name: "context, leading, state, meta", header: <RecordHeader /> },
    { name: "titleControl", header: <ControlHeader /> },
    { name: "narrowTitle, nav", header: <ViewsHeader /> },
    { name: "BackRow", header: <BackRowDemo /> },
  ];
  return variants.map(({ name, header }) => (
    <div key={name} className="space-y-2">
      <p className="type-meta">{name}</p>
      {header}
    </div>
  ));
}

function HeaderGuideline({ split = false }: { split?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-3">
      <PageHeader
        headingLevel={2}
        reserveNavigation={false}
        title={t("projects")}
        primaryAction={split ? undefined : <InviteButton />}
      />
      {split && <InviteButton />}
    </div>
  );
}

function HeaderCountGuideline({ repeated = false }: { repeated?: boolean }) {
  const { t } = useLocale();
  const title = t("designSystemSamplePeople");
  return (
    <PageHeader
      headingLevel={2}
      reserveNavigation={false}
      title={title}
      count={repeated ? undefined : SAMPLE_PEOPLE.length}
      meta={repeated && <CountFacts items={[{ label: title, count: SAMPLE_PEOPLE.length }]} />}
    />
  );
}

function StickyPanelGuideline({ covered = false }: { covered?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="relative h-36 w-full overflow-hidden rounded-control border">
      <p className="absolute inset-x-0 top-0 z-raised border-b bg-background px-3 py-2 type-subheading">
        {t("projects")}
      </p>
      <div className={cn("absolute right-3 w-1/2", covered ? "top-3" : "top-14")}>
        <PropertyList title={t("propertiesTitle")} fold={false}>
          <Property label={t("name")}>{SAMPLE_PEOPLE[0].name}</Property>
        </PropertyList>
      </div>
    </div>
  );
}

export const PAGE_HEADER_DOC: ComponentDoc = {
  purpose: "dsDocPageHeaderPurpose",
  usage: "dsDocPageHeaderUsage",
  accessibility: "dsDocPageHeaderA11y",
  preview: (
    <Preview className="block">
      <ListHeader />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-8">
      <PageHeaderVariants />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropPageHeaderTitle"),
    prop("context", "ReactNode", "dsPropPageHeaderContext"),
    prop("leading", "ReactNode", "dsPropPageHeaderLeading"),
    prop("count", "number", "dsPropPageHeaderCount"),
    prop("titleControl", "ReactNode", "dsPropPageHeaderTitleControl"),
    prop("state", "ReactNode", "dsPropPageHeaderState"),
    prop("meta", "ReactNode", "dsPropPageHeaderMeta"),
    prop("description", "string", "dsPropPageHeaderDescription"),
    prop("primaryAction", "ReactNode", "dsPropPageHeaderPrimary"),
    prop("secondaryActions", "ReactNode", "dsPropPageHeaderSecondary"),
    prop("nav", "ReactNode", "dsPropPageHeaderNav"),
    prop("tabTitle", "string", "dsPropPageHeaderTabTitle"),
    prop("narrowTitle", "string", "dsPropPageHeaderNarrowTitle"),
    prop("headingLevel", "1 | 2", "dsPropPageHeaderLevel", "1"),
    prop("reserveNavigation", "boolean", "dsPropPageHeaderReserve", "true"),
    prop("className", "string", "dsPropClassName"),
    requiredProp("BackRow children", "ReactNode", "dsPropPageHeaderBackRow"),
  ],
  guidelines: [
    {
      do: { text: "dsDocPageHeaderDo1", demo: <HeaderGuideline /> },
      dont: { text: "dsDocPageHeaderDont1", demo: <HeaderGuideline split /> },
    },
    {
      do: { text: "dsDocStatusBadgeDoPlace", demo: <StatusPlacement /> },
      dont: { text: "dsDocStatusBadgeDontPlace", demo: <StatusPlacement misplaced /> },
    },
    {
      do: { text: "dsDocPageHeaderDo3", demo: <HeaderCountGuideline /> },
      dont: { text: "dsDocPageHeaderDont3", demo: <HeaderCountGuideline repeated /> },
    },
    {
      do: { text: "dsDocPageHeaderDo4", demo: <StickyPanelGuideline /> },
      dont: { text: "dsDocPageHeaderDont4", demo: <StickyPanelGuideline covered /> },
    },
  ],
  related: [
    "page-layout",
    "page-section",
    "record-layout",
    "back-link",
    "underline-nav",
    "count-chip",
    "action-group",
    "live-bar",
  ],
};

function PageSectionDemo() {
  const { t } = useLocale();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [projects, setProjects] = useState(["Open Campus", "GreenRoutes"]);
  const name = draft.trim();
  return (
    <div className="w-full max-w-xl">
      <PageSection
        prominent
        title={t("projects")}
        action={
          <DisclosureButton open={adding} controls="ds-section-add" onOpenChange={setAdding}>
            {t("addAction")}
          </DisclosureButton>
        }
      >
        {adding && (
          <form
            noValidate
            id="ds-section-add"
            className="flex gap-2 pb-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name || projects.includes(name)) return;
              setProjects((current) => [...current, name]);
              setDraft("");
              setAdding(false);
            }}
          >
            <Input
              aria-label={t("name")}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button type="submit">{t("saveChanges")}</Button>
          </form>
        )}
        <RowList>
          {projects.map((project) => (
            <PageRow key={project} href={designSystemHref("record")} title={project} />
          ))}
        </RowList>
      </PageSection>
    </div>
  );
}

function PeopleSection({ start, prominent }: { start: number; prominent?: boolean }) {
  const { t } = useLocale();
  return (
    <PageSection
      prominent={prominent}
      title={t(start ? "helpDeskKindMentors" : "designSystemSamplePeople")}
    >
      <RowList>
        {SAMPLE_PEOPLE.slice(start, start + 2).map((person) => (
          <PageRow key={person.id} href={null} title={person.name} />
        ))}
      </RowList>
    </PageSection>
  );
}

function SectionsGuideline({ cards = false }: { cards?: boolean }) {
  return (
    <div className="w-full space-y-(--space-within-section)">
      {[0, 2].map((start) =>
        cards ? (
          <Surface key={start}>
            <PeopleSection start={start} />
          </Surface>
        ) : (
          <PeopleSection key={start} start={start} />
        ),
      )}
    </div>
  );
}

export function SectionCountGuideline({ repeated = false }: { repeated?: boolean }) {
  const { t } = useLocale();
  const title = t(repeated ? "myProjects" : "projects");
  const projects = ["Open Campus", "LocalLens"];
  return (
    <div className="w-full space-y-3">
      {repeated && <CountFacts items={[{ label: title, count: projects.length }]} />}
      <PageSection prominent title={title} count={repeated ? undefined : projects.length}>
        <RowList>
          {projects.map((project) => (
            <PageRow key={project} href={null} compact title={project} />
          ))}
        </RowList>
      </PageSection>
    </div>
  );
}

export const PAGE_SECTION_DOC: ComponentDoc = {
  purpose: "dsDocPageSectionPurpose",
  usage: "dsDocPageSectionUsage",
  accessibility: "dsDocPageSectionA11y",
  playground: ({ prominent }) => (
    <div className="w-full max-w-md">
      <PeopleSection start={0} prominent={prominent === true} />
    </div>
  ),
  preview: (
    <Preview>
      <PageSectionDemo />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropTitle"),
    prop("count", "number", "dsPropPageSectionCount"),
    prop("namedBy", '"view" | "index"', "dsPropPageSectionNamedBy"),
    requiredProp("children", "ReactNode", "dsPropPageSectionChildren"),
    prop("action", "ReactNode", "dsPropPageSectionAction"),
    booleanProp("prominent", "dsPropPageSectionProminent"),
    prop("anchor", "string", "dsPropPageSectionAnchor"),
  ],
  guidelines: [
    {
      do: { text: "dsDocPageSectionDo1", demo: <SectionsGuideline /> },
      dont: { text: "dsDocPageSectionDont1", demo: <SectionsGuideline cards /> },
    },
    {
      do: { text: "dsDocPageSectionDo2", demo: <SectionCountGuideline /> },
      dont: { text: "dsDocPageSectionDont2", demo: <SectionCountGuideline repeated /> },
    },
    {
      rule: "dsRuleAppHeadings",
      why: "dsRuleAppHeadingsWhy",
      do: { text: "dsRuleAppHeadingsDo" },
      dont: { text: "dsRuleAppHeadingsDont" },
    },
    {
      rule: "dsRuleAppMargins",
      why: "dsRuleAppMarginsWhy",
      do: { text: "dsRuleAppMarginsDo" },
      dont: { text: "dsRuleAppMarginsDont" },
    },
  ],
  related: [
    "page-row",
    "limited-section",
    "section-records",
    "page-layout",
    "surface",
    "record-layout",
    "annotated-section",
    "disclosure-button",
  ],
};

function TicketUnit({ nested = false }: { nested?: boolean }) {
  const { t } = useLocale();
  const facts = (
    <>
      <p className="type-row-title">{ADA.name}</p>
      <p className="text-muted-foreground text-sm">{t(SAMPLE_ROLE_LABELS[ADA.role])}</p>
    </>
  );
  return (
    <Surface as="section" aria-label={t("entranceTicket")} className="w-full max-w-xs space-y-2">
      <h3 className="type-subheading">{t("entranceTicket")}</h3>
      {nested ? <Surface padding="compact">{facts}</Surface> : <div>{facts}</div>}
    </Surface>
  );
}

function NameList({ boxed = false }: { boxed?: boolean }) {
  return (
    <ul className={boxed ? "w-full space-y-2" : "w-full divide-y divide-border"}>
      {SAMPLE_PEOPLE.slice(0, 3).map(({ name }) => (
        <li key={name} className={boxed ? undefined : "py-2 text-sm"}>
          {boxed ? (
            <Surface padding="compact" className="text-sm">
              {name}
            </Surface>
          ) : (
            name
          )}
        </li>
      ))}
    </ul>
  );
}

function CardPair({ uneven = false }: { uneven?: boolean }) {
  const { t } = useLocale();
  const cards = [
    { title: "LocalLens", text: t("designSystemSampleLongName") },
    { title: "AquaSense", text: t("designSystemSampleLongText") },
  ];
  return (
    <div className={cn("grid w-full grid-cols-2 gap-3", uneven && "items-start")}>
      {cards.map(({ title, text }) => (
        <Surface key={title} padding="compact" className="min-w-0 space-y-1">
          <p className="truncate type-row-title">{title}</p>
          <p
            className={cn(
              "text-muted-foreground text-sm",
              uneven ? "line-clamp-6" : "line-clamp-2 min-h-[2lh]",
            )}
          >
            {text}
          </p>
        </Surface>
      ))}
    </div>
  );
}

export const SURFACE_DOC: ComponentDoc = {
  purpose: "dsDocSurfacePurpose",
  usage: "dsDocSurfaceUsage",
  accessibility: "dsDocSurfaceA11y",
  playground: ({ padding }) => (
    <Surface padding={padding as (typeof SURFACE_PADDINGS)[number]} className="w-64 text-sm">
      {ADA.name}
    </Surface>
  ),
  preview: (
    <Preview>
      <TicketUnit />
    </Preview>
  ),
  props: [
    {
      name: "padding",
      type: union(SURFACE_PADDINGS.map((value) => `"${value}"`)),
      default: '"default"',
      values: SURFACE_PADDINGS,
      description: "dsPropSurfacePadding",
    },
    prop("as", '"div" | "section" | "article"', "dsPropSurfaceAs", '"div"'),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSurfaceDo1", demo: <TicketUnit /> },
      dont: { text: "dsDocSurfaceDont1", demo: <TicketUnit nested /> },
    },
    {
      rule: "dsRuleSurfaceList",
      why: "dsRuleSurfaceListWhy",
      do: { text: "dsRuleSurfaceListDo", demo: <NameList /> },
      dont: { text: "dsRuleSurfaceListDont", demo: <NameList boxed /> },
    },
    {
      rule: "dsRuleSurfaceCards",
      why: "dsRuleSurfaceCardsWhy",
      do: { text: "dsRuleSurfaceCardsDo", demo: <CardPair /> },
      dont: { text: "dsRuleSurfaceCardsDont", demo: <CardPair uneven /> },
    },
    {
      rule: "dsRuleAppCards",
      why: "dsRuleAppCardsWhy",
      do: { text: "dsRuleAppCardsDo" },
      dont: { text: "dsRuleAppCardsDont" },
    },
  ],
  related: ["page-section", "page-layout", "chart-panel"],
};

function LayoutDemo() {
  const { t } = useLocale();
  return (
    <PageLayout
      width="reading"
      className="rounded-surface border border-dashed p-(--inset-surface)"
    >
      <PageSection prominent title={t("eventTitle")}>
        <p className="text-muted-foreground text-sm">{t("surfaceTagline")}</p>
      </PageSection>
      <PageSection prominent title={t("propertiesTitle")}>
        <p className="text-muted-foreground text-sm">{t("designSystemSampleInfoBody")}</p>
      </PageSection>
    </PageLayout>
  );
}

/** The reference column is narrower than all three, so the widths are drawn to scale. */
function DrawnWidth({ share, children }: { share: string; children?: ReactNode }) {
  return (
    <div className="w-full rounded-control bg-muted">
      <div
        className={`${share} min-h-9 rounded-control border bg-background px-(--inset-compact) py-2 text-xs`}
      >
        {children}
      </div>
    </div>
  );
}

function PagesInTurn({ drift = false }: { drift?: boolean }) {
  return (
    <div className="w-full space-y-2">
      <DrawnWidth share="w-4/5" />
      <DrawnWidth share={drift ? "w-3/5" : "w-4/5"} />
      <DrawnWidth share={drift ? "w-[72%]" : "w-4/5"} />
    </div>
  );
}

function TableUnderViews({ capped = false }: { capped?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-3 text-sm">
      <p className="border-b pb-2 type-label">{t("rooms")}</p>
      <div className={capped ? "w-3/5" : undefined}>
        {["Aula 1.1", "Aula 1.2", "Aula 2.1"].map((room) => (
          <div key={room} className="flex justify-between gap-3 border-b px-2 py-2 last:border-b-0">
            <span className="type-row-title">{room}</span>
            <RoomStatus status="paused" />
          </div>
        ))}
      </div>
    </div>
  );
}

export const PAGE_LAYOUT_DOC: ComponentDoc = {
  purpose: "dsDocPageLayoutPurpose",
  usage: "dsDocPageLayoutUsage",
  accessibility: "dsDocPageLayoutA11y",
  preview: (
    <Preview className="block">
      <LayoutDemo />
    </Preview>
  ),
  variantNotes: [
    {
      label: "workspace",
      title: "dsVariantWidthWorkspace",
      text: "dsVariantWidthWorkspaceText",
      demo: <DrawnWidth share="w-full">100%</DrawnWidth>,
    },
    {
      label: "content",
      title: "dsVariantWidthContent",
      text: "dsVariantWidthContentText",
      demo: <DrawnWidth share="w-4/5">80rem</DrawnWidth>,
    },
    {
      label: "reading",
      title: "dsVariantWidthReading",
      text: "dsVariantWidthReadingText",
      demo: <DrawnWidth share="w-[56%]">56rem</DrawnWidth>,
    },
  ],
  props: [
    prop("width", '"content" | "reading" | "workspace"', "dsPropPageLayoutWidth", '"content"'),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleLayoutWidth",
      why: "dsRuleLayoutWidthWhy",
      do: { text: "dsDocPageLayoutDo1", demo: <PagesInTurn /> },
      dont: { text: "dsDocPageLayoutDont1", demo: <PagesInTurn drift /> },
    },
    {
      rule: "dsRuleLayoutTable",
      why: "dsRuleLayoutTableWhy",
      do: { text: "dsRuleLayoutTableDo", demo: <TableUnderViews /> },
      dont: { text: "dsRuleLayoutTableDont", demo: <TableUnderViews capped /> },
    },
  ],
  related: ["page-header", "page-section", "record-layout", "surface"],
};

const peopleRows = (count: number) =>
  SAMPLE_PEOPLE.slice(0, count).map((person) => (
    <PageRow key={person.id} href={designSystemHref("record")} title={person.name} />
  ));

function LimitedDemo({ count }: { count: number }) {
  const { t } = useLocale();
  return (
    <div className="w-full">
      <LimitedSection title={t("designSystemSamplePeople")}>{peopleRows(count)}</LimitedSection>
    </div>
  );
}

export const LIMITED_SECTION_DOC: ComponentDoc = {
  purpose: "dsDocLimitedSectionPurpose",
  usage: "dsDocLimitedSectionUsage",
  accessibility: "dsDocLimitedSectionA11y",
  preview: (
    <Preview className="block">
      <LimitedDemo count={9} />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label="LimitedList">
        <div className="w-full">
          <LimitedList>{peopleRows(5)}</LimitedList>
        </div>
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropLimitedSectionTitle"),
    requiredProp("children", "ReactNode", "dsPropLimitedSectionChildren"),
    requiredProp("LimitedList children", "ReactNode", "dsPropLimitedSectionList"),
  ],
  guidelines: [
    {
      do: { text: "dsDocLimitedSectionDo1", demo: <LimitedDemo count={9} /> },
      dont: { text: "dsDocLimitedSectionDont1", demo: <LimitedDemo count={4} /> },
    },
  ],
  related: ["page-section", "page-row", "range-pager", "expandable-text"],
};

function VerifyBanner() {
  const { t } = useLocale();
  return (
    <ShellBanner
      tone="warning"
      icon={<EnvelopeSimpleIcon />}
      action={
        <AlertAction onClick={() => toast.success(t("designSystemSampleSent"))}>
          {t("resendEmail")}
        </AlertAction>
      }
    >
      {t("emailNotVerifiedShort")}
    </ShellBanner>
  );
}

function ClosedBanner() {
  const { t } = useLocale();
  return (
    <ShellBanner tone="info" icon={<LockSimpleIcon />} action={null}>
      {t("editionClosedReadOnly", { name: "HackUDC 2027" })}
    </ShellBanner>
  );
}

function OnboardingBanner() {
  const { t } = useLocale();
  return (
    <ShellBanner
      tone="info"
      icon={<ListChecksIcon />}
      action={
        <LinkButton {...ALERT_ACTION} href={designSystemHref("index")}>
          {t("onboardingContinue")}
        </LinkButton>
      }
    >
      {t("onboardingBanner")}
    </ShellBanner>
  );
}

export const SHELL_BANNER_DOC: ComponentDoc = {
  purpose: "dsDocShellBannerPurpose",
  usage: "dsDocShellBannerUsage",
  accessibility: "dsDocShellBannerA11y",
  preview: (
    <Preview className="block px-0">
      <VerifyBanner />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-4 px-0">
      <div>
        <p className="type-meta px-4 md:px-8">warning</p>
        <VerifyBanner />
      </div>
      <div>
        <p className="type-meta px-4 md:px-8">info</p>
        <OnboardingBanner />
      </div>
      <div>
        <p className="type-meta px-4 md:px-8">{"action={null}"}</p>
        <ClosedBanner />
      </div>
    </Preview>
  ),
  props: [
    requiredProp("tone", '"warning" | "info"', "dsPropShellBannerTone"),
    requiredProp("icon", "ReactNode", "dsPropShellBannerIcon"),
    requiredProp("action", "ReactNode", "dsPropShellBannerAction"),
    requiredProp("children", "ReactNode", "dsPropShellBannerChildren"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocShellBannerDo1",
        demo: (
          <div className="-mx-(--inset-surface) w-[calc(100%+2*var(--inset-surface))]">
            <VerifyBanner />
          </div>
        ),
      },
      dont: {
        text: "dsDocShellBannerDont1",
        demo: (
          <div className="-mx-(--inset-surface) w-[calc(100%+2*var(--inset-surface))]">
            <VerifyBanner />
            <OnboardingBanner />
          </div>
        ),
      },
    },
    COUNTDOWN_RULE,
  ],
  related: ["messages", "alert", "stale-data-notice"],
};
