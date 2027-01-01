"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AvatarStack } from "@/components/common/avatar-stack";
import { ChartPanel, downloadChartCsv, type PanelTone } from "@/components/common/chart-panel";
import { CompanyMark } from "@/components/common/company-mark";
import { EmptyState } from "@/components/common/empty-state";
import { InlineTextForm } from "@/components/common/inline-text-form";
import { LinkifiedText } from "@/components/common/linkified-text";
import { Markdown } from "@/components/common/markdown";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { QrCode } from "@/components/common/qr-code";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { SponsorLogo } from "@/components/common/sponsor-logo";
import {
  type ChartLegend,
  type PlotChartType,
  StatsChart,
  type StatsChartDatum,
} from "@/components/common/stats-chart";
import { StatusBadge } from "@/components/common/status-badge";
import { TableAddRow, TableDraftCell, TableDraftRow } from "@/components/common/table-add-row";
import { UserAvatar } from "@/components/common/user-avatar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError } from "@/lib/api";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useDemoRows } from "./demo-rows";
import {
  booleanProp,
  Code,
  type ComponentDoc,
  MatrixRow,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { PANEL_TONES, union } from "./doc-props";
import { useCopyAndDelete } from "./people-demo";
import { COMPANY_LOGO, FULL_BLEED_LOGO, NEGATIVE_LOGO, PORTRAIT } from "./sample-images";
import {
  designSystemHref,
  SAMPLE_BY_ROLE,
  SAMPLE_PEOPLE,
  SAMPLE_ROLE_LABELS,
  SAMPLE_SIGNUPS,
  type SamplePerson,
} from "./samples";

const [ADA, GRACE] = SAMPLE_PEOPLE;

function AvatarBesideName({ decorative }: { decorative: boolean }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <UserAvatar
        name={ADA.name}
        userId={ADA.id}
        image={null}
        decorative={decorative}
        className="size-8"
      />
      {ADA.name}
    </span>
  );
}

function MemberPhoto({ enlarge }: { enlarge?: "control" }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <UserAvatar
        name={ADA.name}
        userId={ADA.id}
        image={PORTRAIT}
        decorative
        enlarge={enlarge}
        className="size-6"
      />
      {ADA.name}
    </span>
  );
}

function PresenceSample() {
  const { t } = useLocale();
  return (
    <UserAvatar
      name={GRACE.name}
      userId={GRACE.id}
      image={null}
      className="size-10"
      presenceLabel={t("designSystemSampleOnline")}
    />
  );
}

export const USER_AVATAR_DOC: ComponentDoc = {
  purpose: "dsDocUserAvatarPurpose",
  usage: "dsDocUserAvatarUsage",
  accessibility: "dsDocUserAvatarA11y",
  preview: (
    <Preview>
      <AvatarBesideName decorative />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-3">
      <MatrixRow label="size-6, size-8, size-10">
        {["size-6", "size-8", "size-10"].map((size) => (
          <UserAvatar key={size} name={ADA.name} userId={ADA.id} image={null} className={size} />
        ))}
      </MatrixRow>
      <MatrixRow label="presenceLabel">
        <PresenceSample />
      </MatrixRow>
      <MatrixRow label="enlarge">
        <MemberPhoto enlarge="control" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("name", "string", "dsPropUserAvatarName"),
    prop("userId", "string | number", "dsPropUserAvatarId"),
    requiredProp("image", "string | null", "dsPropUserAvatarImage"),
    booleanProp("decorative", "dsPropUserAvatarDecorative"),
    prop("presenceLabel", "string", "dsPropUserAvatarPresence"),
    prop("enlarge", '"control" | "nested"', "dsPropUserAvatarEnlarge"),
    prop("className", "string", "dsPropUserAvatarClass"),
  ],
  guidelines: [
    {
      do: { text: "dsDocUserAvatarDo1", demo: <AvatarBesideName decorative /> },
      dont: { text: "dsDocUserAvatarDont1", demo: <AvatarBesideName decorative={false} /> },
    },
    {
      rule: "dsRuleAvatarEnlarge",
      why: "dsRuleAvatarEnlargeWhy",
      do: { text: "dsRuleAvatarEnlargeDo", demo: <MemberPhoto enlarge="control" /> },
      dont: { text: "dsRuleAvatarEnlargeDont", demo: <MemberPhoto /> },
    },
    { do: { text: "dsDocUserAvatarDo2" }, dont: { text: "dsDocUserAvatarDont2" } },
    {
      rule: "dsRuleAppFace",
      do: { text: "dsRuleAppFaceDo" },
      dont: { text: "dsRuleAppFaceDont" },
    },
  ],
  related: ["avatar-stack", "person-cell", "company-mark", "avatar", "mobile-row"],
};

const STACK_PEOPLE = SAMPLE_PEOPLE.slice(0, 7).map(({ id, name }) => ({
  key: id,
  userId: id,
  name,
  image: null,
}));

function StackSample({
  count = 7,
  max,
  nested,
}: {
  count?: number;
  max?: number;
  nested?: boolean;
}) {
  const { t } = useLocale();
  return (
    <AvatarStack
      label={t("scheduleSpeakersLabel")}
      people={STACK_PEOPLE.slice(0, count)}
      max={max}
      nested={nested}
    />
  );
}

function NamedStack({ squeezed = false }: { squeezed?: boolean }) {
  const { t } = useLocale();
  const names = STACK_PEOPLE.slice(0, 4).map(({ name }) => (squeezed ? name : name.split(" ")[0]));
  return (
    <div className="flex w-full max-w-xs items-center gap-2 text-sm">
      <span className="shrink-0">
        <StackSample nested />
      </span>
      <span
        aria-hidden="true"
        className={squeezed ? "min-w-0 truncate" : "min-w-0 wrap-break-word"}
      >
        {names.join(", ")}
      </span>
      {squeezed && (
        <Button variant="outline" className="shrink-0">
          {t("projectPage")}
        </Button>
      )}
    </div>
  );
}

export const AVATAR_STACK_DOC: ComponentDoc = {
  purpose: "dsDocAvatarStackPurpose",
  usage: "dsDocAvatarStackUsage",
  accessibility: "dsDocAvatarStackA11y",
  playground: ({ nested }) => <StackSample nested={nested === true} />,
  preview: (
    <Preview>
      <StackSample />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-3">
      <MatrixRow label="people">
        <StackSample count={1} />
        <StackSample count={3} />
        <StackSample />
      </MatrixRow>
      <MatrixRow label="nested">
        <StackSample nested />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("people", "StackPerson[]", "dsPropAvatarStackPeople"),
    requiredProp("label", "string", "dsPropAvatarStackLabel"),
    prop("max", "number", "dsPropAvatarStackMax", "4"),
    booleanProp("nested", "dsPropAvatarStackNested"),
    prop("className", "string", "dsPropAvatarStackClass"),
  ],
  guidelines: [
    {
      do: { text: "dsDocAvatarStackDo1", demo: <StackSample /> },
      dont: { text: "dsDocAvatarStackDont1", demo: <StackSample max={7} /> },
    },
    { do: { text: "dsDocAvatarStackDo2" }, dont: { text: "dsDocAvatarStackDont2" } },
    {
      rule: "dsRuleStackNames",
      why: "dsRuleStackNamesWhy",
      do: { text: "dsRuleStackNamesDo", demo: <NamedStack /> },
      dont: { text: "dsRuleStackNamesDont", demo: <NamedStack squeezed /> },
    },
    {
      rule: "dsRuleAppStack",
      do: { text: "dsRuleAppStackDo" },
      dont: { text: "dsRuleAppStackDont" },
    },
  ],
  related: ["user-avatar", "person-cell", "popover"],
};

const BROKEN_IMAGE = "data:image/png;base64,broken";
const COMPANY = "Acme Labs";

function OnDark({ children }: { children: React.ReactNode }) {
  return (
    <div className="dark rounded-surface bg-background p-(--inset-compact) text-foreground">
      {children}
    </div>
  );
}

function NamedMark({ named = true }: { named?: boolean }) {
  return (
    <span className="flex items-center gap-2 text-sm">
      <CompanyMark name={COMPANY} logoUrl={COMPANY_LOGO} />
      {named && COMPANY}
    </span>
  );
}

export const COMPANY_MARK_DOC: ComponentDoc = {
  purpose: "dsDocCompanyMarkPurpose",
  usage: "dsDocCompanyMarkUsage",
  accessibility: "dsDocCompanyMarkA11y",
  playground: ({ compact, size }) => (
    <CompanyMark
      name={COMPANY}
      logoUrl={COMPANY_LOGO}
      compact={compact === true}
      size={size as "default" | "header" | "large"}
    />
  ),
  preview: (
    <Preview>
      <NamedMark />
      <span className="flex items-center gap-2 text-sm">
        <CompanyMark name="Globex Systems" logoUrl={null} />
        {"Globex Systems"}
      </span>
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-3">
      <MatrixRow label="logoNegativeUrl">
        <CompanyMark name={COMPANY} logoUrl={COMPANY_LOGO} logoNegativeUrl={NEGATIVE_LOGO} />
        <OnDark>
          <CompanyMark name={COMPANY} logoUrl={COMPANY_LOGO} logoNegativeUrl={NEGATIVE_LOGO} />
        </OnDark>
      </MatrixRow>
      <MatrixRow label="logoUrl={null}">
        <CompanyMark name={COMPANY} logoUrl={null} />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("name", "string", "dsPropCompanyMarkName"),
    requiredProp("logoUrl", "string | null | undefined", "dsPropCompanyMarkLogo"),
    prop("logoNegativeUrl", "string | null", "dsPropCompanyMarkNegative"),
    booleanProp("compact", "dsPropCompanyMarkCompact"),
    {
      name: "size",
      type: '"default" | "header" | "large"',
      default: '"default"',
      values: ["default", "header", "large"],
      description: "dsPropCompanyMarkSize",
    },
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocCompanyMarkDo1", demo: <NamedMark /> },
      dont: { text: "dsDocCompanyMarkDont1", demo: <NamedMark named={false} /> },
    },
    {
      rule: "dsRuleAppLogo",
      do: { text: "dsRuleAppLogoDo" },
      dont: { text: "dsRuleAppLogoDont" },
    },
  ],
  related: ["sponsor-logo", "user-avatar", "avatar"],
};

function LogoAlignment({ className }: { className?: string }) {
  return (
    <div className="grid w-full gap-3">
      {[COMPANY_LOGO, FULL_BLEED_LOGO].map((logo) => (
        <div key={logo} className="h-16">
          <SponsorLogo
            logoUrl={logo}
            alt={COMPANY}
            className={cn("size-full object-contain", className)}
          />
        </div>
      ))}
    </div>
  );
}

export const SPONSOR_LOGO_DOC: ComponentDoc = {
  purpose: "dsDocSponsorLogoPurpose",
  usage: "dsDocSponsorLogoUsage",
  accessibility: "dsDocSponsorLogoA11y",
  preview: (
    <Preview>
      <SponsorLogo logoUrl={COMPANY_LOGO} alt={COMPANY} className="h-16" />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-3">
      <MatrixRow label="inset">
        <SponsorLogo logoUrl={FULL_BLEED_LOGO} alt={COMPANY} className="h-16" />
      </MatrixRow>
      <MatrixRow label="inset={false}">
        <SponsorLogo logoUrl={FULL_BLEED_LOGO} alt={COMPANY} className="h-16" inset={false} />
      </MatrixRow>
      <MatrixRow label="logoNegativeUrl">
        <OnDark>
          <SponsorLogo
            logoUrl={COMPANY_LOGO}
            logoNegativeUrl={NEGATIVE_LOGO}
            alt={COMPANY}
            className="h-16"
          />
        </OnDark>
      </MatrixRow>
      <MatrixRow label="fallback">
        <SponsorLogo
          logoUrl={BROKEN_IMAGE}
          alt={COMPANY}
          className="h-16"
          fallback={<span className="type-row-title">{COMPANY}</span>}
        />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("logoUrl", "string", "dsPropSponsorLogoUrl"),
    prop("logoNegativeUrl", "string | null", "dsPropSponsorLogoNegative"),
    requiredProp("alt", "string", "dsPropSponsorLogoAlt"),
    prop("inset", "boolean", "dsPropSponsorLogoInset", "true"),
    prop("fallback", "ReactNode", "dsPropSponsorLogoFallback"),
    prop("className", "string", "dsPropSponsorLogoClass"),
    prop("onError", "() => void", "dsPropSponsorLogoError"),
    prop("onLoad", "(event) => void", "dsPropSponsorLogoLoad"),
  ],
  guidelines: [
    {
      do: {
        text: "dsDocSponsorLogoDo1",
        demo: (
          <SponsorLogo
            logoUrl={BROKEN_IMAGE}
            alt={COMPANY}
            fallback={<span className="type-row-title">{COMPANY}</span>}
          />
        ),
      },
      dont: {
        text: "dsDocSponsorLogoDont1",
        demo: <SponsorLogo logoUrl={BROKEN_IMAGE} alt="" className="size-10 border" />,
      },
    },
    {
      do: { text: "dsDocSponsorLogoDo2", demo: <LogoAlignment /> },
      dont: {
        text: "dsDocSponsorLogoDont2",
        demo: <LogoAlignment className="origin-left object-left" />,
      },
    },
  ],
  related: ["company-mark", "avatar"],
};

const AVATAR_SIZES = ["sm", "default", "lg"] as const;

export const AVATAR_DOC: ComponentDoc = {
  purpose: "dsDocAvatarPurpose",
  usage: "dsDocAvatarUsage",
  accessibility: "dsDocAvatarA11y",
  playground: ({ size }) => (
    <Avatar size={size as (typeof AVATAR_SIZES)[number]}>
      <AvatarFallback>{"AB"}</AvatarFallback>
    </Avatar>
  ),
  preview: (
    <Preview>
      <Avatar size="lg">
        <AvatarImage src={FULL_BLEED_LOGO} alt="" />
        <AvatarFallback>{"AB"}</AvatarFallback>
      </Avatar>
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-3">
      <MatrixRow label="AvatarImage">
        <Avatar>
          <AvatarImage src={FULL_BLEED_LOGO} alt="" />
          <AvatarFallback>{"AB"}</AvatarFallback>
        </Avatar>
      </MatrixRow>
      <MatrixRow label="AvatarFallback">
        <Avatar>
          <AvatarImage src={BROKEN_IMAGE} alt="" />
          <AvatarFallback>{"AB"}</AvatarFallback>
        </Avatar>
      </MatrixRow>
      <MatrixRow label="sm, default, lg">
        {AVATAR_SIZES.map((size) => (
          <Avatar key={size} size={size}>
            <AvatarFallback>{"AB"}</AvatarFallback>
          </Avatar>
        ))}
      </MatrixRow>
    </Preview>
  ),
  props: [
    prop("AvatarImage src", "string", "dsPropAvatarImageSrc"),
    prop("AvatarImage alt", "string", "dsPropAvatarImageAlt"),
    prop("AvatarFallback children", "ReactNode", "dsPropAvatarFallback"),
    {
      name: "size",
      type: '"sm" | "default" | "lg"',
      default: '"default"',
      values: AVATAR_SIZES,
      description: "dsPropAvatarSize",
    },
  ],
  guidelines: [
    {
      do: {
        text: "dsDocAvatarDo1",
        demo: (
          <Avatar>
            <AvatarImage src={BROKEN_IMAGE} alt="" />
            <AvatarFallback>{"AB"}</AvatarFallback>
          </Avatar>
        ),
      },
      dont: {
        text: "dsDocAvatarDont1",
        demo: (
          <Avatar className="border">
            <AvatarImage src={BROKEN_IMAGE} alt="" />
          </Avatar>
        ),
      },
    },
  ],
  related: ["user-avatar", "company-mark", "sponsor-logo"],
};

function QrDemo({
  label = "entranceTicket",
  value = "hackos:ticket:12345",
  ...props
}: { label?: MessageKey } & Partial<
  Pick<React.ComponentProps<typeof QrCode>, "value" | "variant" | "showValue" | "showLabel">
>) {
  const { t } = useLocale();
  return <QrCode {...props} value={value} label={t(label)} className="w-48" />;
}

export const QR_CODE_DOC: ComponentDoc = {
  purpose: "dsDocQrCodePurpose",
  usage: "dsDocQrCodeUsage",
  accessibility: "dsDocQrCodeA11y",
  playground: ({ variant, showValue, showLabel }) => (
    <QrDemo
      variant={variant as "card" | "plain"}
      showValue={showValue === true}
      showLabel={showLabel === true}
    />
  ),
  preview: (
    <Preview>
      <QrDemo />
    </Preview>
  ),
  states: (
    <Preview>
      <QrDemo value={null} label="currentBadge" />
    </Preview>
  ),
  props: [
    requiredProp("value", "string | null", "dsPropQrCodeValue"),
    requiredProp("label", "string", "dsPropQrCodeLabel"),
    {
      name: "variant",
      type: '"card" | "plain"',
      default: '"card"',
      values: ["card", "plain"],
      description: "dsPropQrCodeVariant",
    },
    prop("showValue", "boolean", "dsPropQrCodeShowValue", "true"),
    prop("showLabel", "boolean", "dsPropQrCodeShowLabel", "true"),
    prop("emptyArt", "EmptyArtKind", "dsPropQrCodeEmptyArt", '"scan"'),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocQrCodeDo1", demo: <QrDemo /> },
      dont: { text: "dsDocQrCodeDont1", demo: <QrDemo showValue={false} /> },
    },
  ],
  related: ["copy-value", "empty-state"],
};

function RowActionsDemo({
  revealOnRowHover = false,
  menuOnly = false,
}: {
  revealOnRowHover?: boolean;
  menuOnly?: boolean;
}) {
  const { t } = useLocale();
  const { rows, setRows, remove, update } = useDemoRows(SAMPLE_PEOPLE.slice(0, 3));
  const [editing, setEditing] = useState<string | null>(null);
  const editorId = (id: string) => `ds-row-${revealOnRowHover}-${menuOnly}-${id}`;
  const copyAndDelete = useCopyAndDelete(setRows, remove);
  const actionsFor = (person: SamplePerson): RowAction[] => [
    {
      id: "edit",
      label: t("editRowAria", { name: person.name }),
      icon: <PencilSimpleIcon aria-hidden="true" />,
      inline: true,
      editorId: editorId(person.id),
      onSelect: () => setEditing(person.id),
    },
    {
      id: "open",
      label: t("designSystemSampleOpen"),
      icon: <ArrowSquareOutIcon aria-hidden="true" />,
      href: designSystemHref("record"),
    },
    ...copyAndDelete(person),
  ];
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("name")}</TableHead>
          <TableHead className="w-24" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((person) => (
          <TableRow key={person.id} className="group/row">
            <TableCell>
              {editing === person.id ? (
                <InlineTextForm
                  id={editorId(person.id)}
                  label={t("name")}
                  value={person.name}
                  onSave={async (next) => {
                    update(person.id, { name: next ?? person.name });
                  }}
                  onClose={() => setEditing(null)}
                />
              ) : (
                person.name
              )}
            </TableCell>
            <TableCell>
              <RowActions
                actions={actionsFor(person)}
                menuOnly={menuOnly}
                revealOnRowHover={revealOnRowHover}
                menuLabel={t("rowActionsAria", { name: person.name })}
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function DeleteGuideline({ exposed = false }: { exposed?: boolean }) {
  const { t } = useLocale();
  const { rows, remove } = useDemoRows([ADA]);
  if (rows.length === 0)
    return <span className="text-sm text-muted-foreground">{t("designSystemSampleRemoved")}</span>;
  return (
    <span className="flex w-full items-center justify-between gap-3 text-sm">
      {ADA.name}
      {exposed ? (
        <IconButton variant="ghost" label={t("deleteAction")} onClick={() => remove([ADA.id])}>
          <TrashIcon aria-hidden="true" />
        </IconButton>
      ) : (
        <RowActions
          menuLabel={t("rowActionsAria", { name: ADA.name })}
          actions={[
            {
              id: "delete",
              label: t("deleteAction"),
              icon: <TrashIcon aria-hidden="true" />,
              destructive: true,
              onSelect: () => remove([ADA.id]),
            },
          ]}
        />
      )}
    </span>
  );
}

export const ROW_ACTIONS_DOC: ComponentDoc = {
  purpose: "dsDocRowActionsPurpose",
  usage: "dsDocRowActionsUsage",
  accessibility: "dsDocRowActionsA11y",
  preview: (
    <Preview className="block">
      <RowActionsDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-8">
      <div className="space-y-2">
        <p className="type-meta">revealOnRowHover</p>
        <RowActionsDemo revealOnRowHover />
      </div>
      <div className="space-y-2">
        <p className="type-meta">menuOnly</p>
        <RowActionsDemo menuOnly />
      </div>
    </Preview>
  ),
  props: [
    requiredProp("actions", "RowAction[]", "dsPropRowActionsActions"),
    requiredProp("actions[].id", "string", "dsPropRowActionsId"),
    requiredProp("actions[].label", "string", "dsPropRowActionsLabel"),
    requiredProp("actions[].icon", "ReactNode", "dsPropRowActionsIcon"),
    prop("actions[].onSelect", "() => void", "dsPropRowActionsSelect"),
    prop("actions[].href", "string", "dsPropRowActionsHref"),
    prop("actions[].inline", "boolean", "dsPropRowActionsInline"),
    prop("actions[].showLabel", "boolean", "dsPropRowActionsShowLabel"),
    prop("actions[].destructive", "boolean", "dsPropRowActionsDestructive"),
    prop("actions[].disabled", "boolean", "dsPropDisabled"),
    prop("actions[].loading", "boolean", "dsPropLoading"),
    prop("actions[].editorId", "string", "dsPropRowActionsEditorId"),
    prop("menuLabel", "string", "dsPropRowActionsMenuLabel"),
    booleanProp("menuOnly", "dsPropRowActionsMenuOnly"),
    prop("slots", "number", "dsPropRowActionsSlots", "2"),
    booleanProp("revealOnRowHover", "dsPropRowActionsReveal"),
  ],
  guidelines: [
    {
      do: { text: "dsDocRowActionsDo1", demo: <DeleteGuideline /> },
      dont: { text: "dsDocRowActionsDont1", demo: <DeleteGuideline exposed /> },
    },
  ],
  related: [
    "data-table",
    "editable-row-actions",
    "more-menu",
    "mobile-row",
    "icon-button",
    "inline-text-form",
  ],
};

function AddRowDemo({
  people = SAMPLE_PEOPLE.slice(0, 2),
  label,
  disabled,
  written,
  saving,
}: {
  people?: readonly SamplePerson[];
  label?: string;
  disabled?: boolean;
  /** Starts with the draft row open and this text in it. */
  written?: string;
  saving?: boolean;
}) {
  const { t } = useLocale();
  const { rows, setRows } = useDemoRows(people);
  const [draft, setDraft] = useState<string | null>(written ?? null);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("name")}</TableHead>
          <TableHead className="w-24" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((person) => (
          <TableRow key={person.id}>
            <TableCell colSpan={2}>{person.name}</TableCell>
          </TableRow>
        ))}
        {draft === null ? (
          <TableAddRow
            label={label ?? t("addAction")}
            colSpan={2}
            disabled={disabled}
            onClick={() => setDraft("")}
          />
        ) : (
          <TableDraftRow
            ready={Boolean(draft.trim())}
            saving={saving}
            onSave={() => {
              setRows((current) => [
                ...current,
                { ...ADA, id: `new-${current.length}`, name: draft.trim() },
              ]);
              setDraft(null);
            }}
            onCancel={() => setDraft(null)}
          >
            <TableDraftCell>
              <Input
                aria-label={t("name")}
                autoFocus={written === undefined}
                disabled={saving}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </TableDraftCell>
          </TableDraftRow>
        )}
      </TableBody>
    </Table>
  );
}

const LONG_DRAFT = ["name", "email", "colRole", "designSystemSamplePhone", "notesLabel"] as const;

function LongDraft() {
  const { t } = useLocale();
  return (
    <Table>
      <TableHeader>
        <TableRow>
          {LONG_DRAFT.map((field) => (
            <TableHead key={field}>{t(field)}</TableHead>
          ))}
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableDraftRow onSave={() => {}} onCancel={() => {}} ready={false}>
          {LONG_DRAFT.map((field) => (
            <TableDraftCell key={field}>
              <Input aria-label={t(field)} className="w-28" />
            </TableDraftCell>
          ))}
        </TableDraftRow>
      </TableBody>
    </Table>
  );
}

export const TABLE_ADD_ROW_DOC: ComponentDoc = {
  purpose: "dsDocTableAddRowPurpose",
  usage: "dsDocTableAddRowUsage",
  accessibility: "dsDocTableAddRowA11y",
  preview: (
    <Preview className="block">
      <AddRowDemo />
    </Preview>
  ),
  playground: ({ label, disabled }) => (
    <AddRowDemo label={String(label)} disabled={disabled === true} />
  ),
  variantNotes: [
    {
      label: "TableDraftRow",
      title: "dsVariantDraftRow",
      text: "dsVariantDraftRowText",
      demo: <AddRowDemo written="Katherine Johnson" />,
    },
  ],
  states: (
    <Preview className="block space-y-8">
      <div className="space-y-2">
        <p className="type-meta">{"ready={false}"}</p>
        <AddRowDemo written="" />
      </div>
      <div className="space-y-2">
        <p className="type-meta">saving</p>
        <AddRowDemo written="Katherine Johnson" saving />
      </div>
    </Preview>
  ),
  props: [
    { ...requiredProp("label", "string", "dsPropTableAddRowLabel"), sample: "addAction" },
    requiredProp("colSpan", "number", "dsPropTableAddRowSpan"),
    requiredProp("onClick", "() => void", "dsPropTableAddRowClick"),
    prop("disabled", "boolean", "dsPropDisabled"),
    requiredProp("TableDraftRow onSave", "() => void", "dsPropTableAddRowSave"),
    requiredProp("TableDraftRow onCancel", "() => void", "dsPropTableAddRowCancel"),
    { ...prop("TableDraftRow saving", "boolean", "dsPropTableAddRowSaving"), fixed: true },
    { ...prop("TableDraftRow ready", "boolean", "dsPropTableAddRowReady", "true"), fixed: true },
    requiredProp("TableDraftRow children", "ReactNode", "dsPropTableAddRowCells"),
  ],
  guidelines: [
    {
      rule: "dsRuleDraftShort",
      why: "dsRuleDraftShortWhy",
      do: { text: "dsDocTableAddRowDo1", demo: <AddRowDemo written="Katherine Johnson" /> },
      dont: { text: "dsDocTableAddRowDont1", demo: <LongDraft /> },
    },
  ],
  related: ["data-table", "row-actions", "inline-text-cell", "sponsor-sheet"],
};

function MarkdownDemo() {
  const { t } = useLocale();
  return <Markdown>{t("designSystemSampleMarkdown")}</Markdown>;
}

function LinkifiedDemo() {
  const { t } = useLocale();
  return <LinkifiedText text={t("designSystemSampleLinks")} className="block text-sm" />;
}

function HeadingSource({ marks }: { marks: string }) {
  const { t } = useLocale();
  return (
    <p className="w-full rounded-control border bg-muted/50 px-(--inset-compact) py-2">
      <Code>{`${marks} ${t("dsSampleHeading")}`}</Code>
    </p>
  );
}

export const MARKDOWN_DOC: ComponentDoc = {
  purpose: "dsDocMarkdownPurpose",
  usage: "dsDocMarkdownUsage",
  accessibility: "dsDocMarkdownA11y",
  preview: (
    <Preview className="block">
      <MarkdownDemo />
    </Preview>
  ),
  playground: ({ children }) => <Markdown>{String(children)}</Markdown>,
  variantNotes: [
    {
      label: "LinkifiedText",
      title: "dsVariantLinkified",
      text: "dsVariantLinkifiedText",
      demo: <LinkifiedDemo />,
    },
  ],
  props: [
    {
      ...requiredProp("children", "string", "dsPropMarkdownChildren"),
      sample: "dsSampleMarkdownLine",
    },
    prop("className", "string", "dsPropClassName"),
    requiredProp("LinkifiedText text", "string", "dsPropMarkdownLinkified"),
    prop("LinkifiedText className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      rule: "dsRuleMarkdownLevel",
      why: "dsRuleMarkdownLevelWhy",
      do: { text: "dsDocMarkdownDo1", demo: <HeadingSource marks="###" /> },
      dont: { text: "dsDocMarkdownDont1", demo: <HeadingSource marks="#" /> },
    },
  ],
  related: ["markdown-field", "expandable-text"],
};

type RecordsState = "ready" | "loading" | "empty" | "error" | "forbidden";

function RecordsDemo({ start }: { start: RecordsState }) {
  const { t } = useLocale();
  const [state, setState] = useState(start);
  const failures: Partial<Record<RecordsState, ApiError>> = {
    error: new ApiError(503, "SERVICE_UNAVAILABLE", ""),
    forbidden: new ApiError(403, "FORBIDDEN", ""),
  };
  const people = SAMPLE_PEOPLE.slice(0, 3);
  return (
    <PageSection title={t("designSystemSamplePeople")}>
      <SectionRecords
        query={{
          data: state === "ready" ? people : state === "empty" ? [] : null,
          error: failures[state] ?? null,
          refetch: async () => {
            setState("loading");
            window.setTimeout(() => setState("ready"), 600);
          },
        }}
        failure={t("couldNotLoadDirectory")}
        empty={<EmptyState art="contacts" title={t("designSystemSampleEmpty")} />}
      >
        {(rows) => (
          <RowList>
            {rows.map((person) => (
              <PageRow
                key={person.id}
                href={designSystemHref("record")}
                title={person.name}
                subtitle={t(SAMPLE_ROLE_LABELS[person.role])}
              />
            ))}
          </RowList>
        )}
      </SectionRecords>
    </PageSection>
  );
}

export const SECTION_RECORDS_DOC: ComponentDoc = {
  purpose: "dsDocSectionRecordsPurpose",
  usage: "dsDocSectionRecordsUsage",
  accessibility: "dsDocSectionRecordsA11y",
  preview: (
    <Preview className="block">
      <RecordsDemo start="ready" />
    </Preview>
  ),
  states: (
    <Preview className="block space-y-8">
      {(["loading", "empty", "error"] as const).map((state) => (
        <div key={state} className="space-y-2">
          <p className="type-meta">{state}</p>
          <RecordsDemo start={state} />
        </div>
      ))}
    </Preview>
  ),
  props: [
    requiredProp("query", "{ data: T[] | null, error, refetch }", "dsPropSectionRecordsQuery"),
    requiredProp("failure", "string", "dsPropSectionRecordsFailure"),
    requiredProp("empty", "ReactNode", "dsPropSectionRecordsEmpty"),
    requiredProp("children", "(rows: T[]) => ReactNode", "dsPropSectionRecordsChildren"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSectionRecordsDo1", demo: <RecordsDemo start="forbidden" /> },
      dont: { text: "dsDocSectionRecordsDont1", demo: <UselessRetry /> },
    },
  ],
  related: ["page-section", "load-failure", "skeleton", "empty-state", "stale-data-notice"],
};

function UselessRetry() {
  const { t } = useLocale();
  const [attempts, setAttempts] = useState(0);
  return (
    <div className="w-full">
      <PageSection title={t("designSystemSamplePeople")}>
        <EmptyState
          key={attempts}
          art="unplugged"
          title={t("couldNotLoadDirectory")}
          action={
            <Button variant="outline" onClick={() => setAttempts((count) => count + 1)}>
              {t("retry")}
            </Button>
          }
        />
      </PageSection>
    </div>
  );
}

const TONE_STATES: Record<PanelTone, MessageKey | null> = {
  neutral: null,
  success: "designSystemSampleOnTarget",
  danger: "designSystemSampleOverCapacity",
  warning: "designSystemSampleNearLimit",
  info: "dataFreshnessProvisional",
};

function ChartPanelDemo({
  empty = false,
  tone = "neutral",
}: {
  empty?: boolean;
  tone?: PanelTone;
}) {
  const { t } = useLocale();
  const [type, setType] = useState<PlotChartType>("bar");
  const title = t("designSystemSampleByRole");
  const rows = SAMPLE_BY_ROLE.map(({ label, n }) => ({ label: t(SAMPLE_ROLE_LABELS[label]), n }));
  const state = TONE_STATES[tone];
  return (
    <ChartPanel
      title={title}
      tone={tone}
      state={state ? <StatusBadge tone={tone}>{t(state)}</StatusBadge> : undefined}
      empty={empty ? t("noDistributionData") : null}
      types={[
        { value: "bar", label: t("chartTypeBar") },
        { value: "pie", label: t("chartTypePie") },
        { value: "line", label: t("chartTypeLine") },
      ]}
      type={type}
      onTypeChange={(next) => setType(next as PlotChartType)}
      onExport={() => downloadChartCsv(title, rows)}
      className="w-full max-w-md"
    >
      <StatsChart data={rows} type={type} title={title} />
    </ChartPanel>
  );
}

/** Outside the component: StatsChart redraws whenever its data is a new array. */
const SIGNUPS_BY_EDITION: StatsChartDatum[] = SAMPLE_SIGNUPS.flatMap(({ label, n }) => [
  { label, n, series: "2026" },
  { label, n: Math.round(n * 1.3), series: "2027" },
]);

function SeriesDemo() {
  const { t } = useLocale();
  const [legend, setLegend] = useState<ChartLegend | null>(null);
  const title = t("designSystemSampleSignups");
  return (
    <ChartPanel
      title={title}
      series={legend?.names.map((name) => ({
        name,
        shown: legend.selected[name] !== false,
        toggle: () => legend.toggle(name),
      }))}
      onExport={() => downloadChartCsv(title, SIGNUPS_BY_EDITION)}
      className="w-full max-w-md"
    >
      <StatsChart data={SIGNUPS_BY_EDITION} type="line" title={title} onLegendChange={setLegend} />
    </ChartPanel>
  );
}

function EmptyChart({ explained }: { explained: boolean }) {
  const { t } = useLocale();
  return (
    <ChartPanel
      title={t("designSystemSampleByRole")}
      empty={explained ? t("noDistributionData") : null}
      className="w-full"
    >
      <div className="h-24 border-b border-l" />
    </ChartPanel>
  );
}

export const CHART_PANEL_DOC: ComponentDoc = {
  purpose: "dsDocChartPanelPurpose",
  usage: "dsDocChartPanelUsage",
  accessibility: "dsDocChartPanelA11y",
  playground: ({ tone }) => <ChartPanelDemo tone={tone as PanelTone} />,
  preview: (
    <Preview>
      <ChartPanelDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label="series">
        <SeriesDemo />
      </MatrixRow>
    </Preview>
  ),
  states: (
    <Preview className="block">
      <MatrixRow label="empty">
        <ChartPanelDemo empty />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropChartPanelTitle"),
    prop("state", "ReactNode", "dsPropChartPanelState"),
    {
      name: "tone",
      type: union(PANEL_TONES.map((tone) => `"${tone}"`)),
      default: '"neutral"',
      values: PANEL_TONES,
      description: "dsPropChartPanelTone",
    },
    prop("types", "{ value, label }[]", "dsPropChartPanelTypes"),
    prop("type", "string", "dsPropChartPanelType"),
    prop("onTypeChange", "(type: string) => void", "dsPropChartPanelTypeChange"),
    prop("series", "{ name, shown, toggle }[]", "dsPropChartPanelSeries"),
    prop("onExport", "() => void", "dsPropChartPanelExport"),
    prop("empty", "string | null", "dsPropChartPanelEmpty"),
    prop("children", "ReactNode", "dsPropChartPanelChildren"),
    prop("className", "string", "dsPropClassName"),
    requiredProp("StatsChart data", "StatsChartDatum[]", "dsPropChartPanelData"),
    requiredProp("StatsChart type", '"bar" | "pie" | "line" | "flow"', "dsPropChartPanelChartType"),
    requiredProp("StatsChart title", "string", "dsPropChartPanelChartTitle"),
    prop("StatsChart height", "number | string", "dsPropChartPanelHeight"),
    prop("StatsChart note", "ReactNode", "dsPropChartPanelNote"),
    {
      name: "StatsChart legend",
      type: "boolean",
      default: "true",
      fixed: true,
      description: "dsPropChartPanelLegend",
    },
    prop(
      "StatsChart onLegendChange",
      "(legend: ChartLegend) => void",
      "dsPropChartPanelLegendChange",
    ),
  ],
  guidelines: [
    {
      do: { text: "dsDocChartPanelDo1", demo: <EmptyChart explained /> },
      dont: { text: "dsDocChartPanelDont1", demo: <EmptyChart explained={false} /> },
    },
  ],
  related: ["kpi-strip", "figure-list", "data-table", "surface", "status-badge", "time-grid"],
};
