"use client";

import { PencilIcon } from "@phosphor-icons/react/dist/csr/Pencil";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { StatsChart } from "@/app/(app)/logistics/stats/stats-chart";
import { ChartPanel, type PanelTone } from "@/components/common/chart-panel";
import { CompanyMark } from "@/components/common/company-mark";
import { InlineTextForm } from "@/components/common/inline-text-form";
import { LinkifiedText } from "@/components/common/linkified-text";
import { Markdown } from "@/components/common/markdown";
import { QrCode } from "@/components/common/qr-code";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { StatusBadge } from "@/components/common/status-badge";
import { TableAddRow, TableDraftCell, TableDraftRow } from "@/components/common/table-add-row";
import { UserAvatar } from "@/components/common/user-avatar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLocale } from "@/lib/i18n";
import { type ComponentDoc, MatrixRow, Preview, requiredProp, textGuideline } from "./doc-kit";
import { PANEL_TONES, union } from "./doc-props";
import { SAMPLE_BY_ROLE, SAMPLE_PEOPLE } from "./samples";

export const USER_AVATAR_DOC: ComponentDoc = {
  purpose: "dsDocUserAvatarPurpose",
  usage: "dsDocUserAvatarUsage",
  accessibility: "dsDocUserAvatarA11y",
  preview: (
    <Preview>
      <UserAvatar name="Ada Lovelace" userId={1} image={null} className="size-10" />
      <UserAvatar
        name="Alan Turing"
        userId={2}
        image={null}
        className="size-10"
        presenceLabel="Online"
      />
      <UserAvatar name="Grace Hopper" userId={3} image={null} className="size-10" decorative />
      <Avatar className="size-10">
        <AvatarFallback>{"AB"}</AvatarFallback>
      </Avatar>
    </Preview>
  ),
  variants: (
    <div className="w-full space-y-3">
      <MatrixRow label="size-6, size-8, size-10">
        {["size-6", "size-8", "size-10"].map((size) => (
          <UserAvatar key={size} name="Ada Lovelace" userId={1} image={null} className={size} />
        ))}
      </MatrixRow>
      <MatrixRow label="broken image">
        <UserAvatar
          name="Ada Lovelace"
          userId={1}
          image="/api/users/0/photo-that-does-not-exist"
          className="size-10"
        />
      </MatrixRow>
    </div>
  ),
  props: [
    requiredProp("name", "string", "dsPropUserAvatarName"),
    { name: "userId", type: "string | number", description: "dsPropUserAvatarId" },
    requiredProp("image", "string | null", "dsPropUserAvatarImage"),
    {
      name: "decorative",
      type: "boolean",
      default: "false",
      description: "dsPropUserAvatarDecorative",
    },
    { name: "presenceLabel", type: "string", description: "dsPropUserAvatarPresence" },
  ],
  guidelines: [textGuideline("dsDocUserAvatarDo1", "dsDocUserAvatarDont1")],
  related: ["company-mark", "status-badge"],
};

const COMPANY_LOGO =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Ccircle cx='32' cy='32' r='24' fill='%23334155'/%3E%3C/svg%3E";

export const COMPANY_MARK_DOC: ComponentDoc = {
  purpose: "dsDocCompanyMarkPurpose",
  usage: "dsDocCompanyMarkUsage",
  accessibility: "dsDocCompanyMarkA11y",
  preview: (
    <Preview>
      <CompanyMark name="Acme Labs" logoUrl={null} />
      <CompanyMark name="Globex" logoUrl={null} compact />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <div className="w-full space-y-3">
        <MatrixRow label="logo">
          <CompanyMark name="Acme Labs" logoUrl={COMPANY_LOGO} />
        </MatrixRow>
        <MatrixRow label="logoNegativeUrl">
          <CompanyMark name="Acme Labs" logoUrl={COMPANY_LOGO} logoNegativeUrl={COMPANY_LOGO} />
        </MatrixRow>
        <MatrixRow label="broken logo">
          <CompanyMark name="Acme Labs" logoUrl="https://invalid.example/missing-logo.svg" />
        </MatrixRow>
      </div>
    </Preview>
  ),
  props: [
    requiredProp("name", "string", "dsPropCompanyMarkName"),
    requiredProp("logoUrl / logoNegativeUrl", "string | null", "dsPropCompanyMarkLogo"),
    { name: "compact", type: "boolean", default: "false", description: "dsPropCompanyMarkCompact" },
    {
      name: "size",
      type: '"default" | "large"',
      default: '"default"',
      description: "dsPropCompanyMarkSize",
    },
  ],
  related: ["user-avatar"],
};

export const QR_CODE_DOC: ComponentDoc = {
  purpose: "dsDocQrCodePurpose",
  usage: "dsDocQrCodeUsage",
  accessibility: "dsDocQrCodeA11y",
  preview: (
    <Preview>
      <QrCode value="hackos:ticket:12345" label="12345" className="w-48" />
      <QrCode value={null} label="12345" className="w-48" />
    </Preview>
  ),
  props: [
    requiredProp("value", "string | null", "dsPropQrCodeValue"),
    requiredProp("label", "string", "dsPropQrCodeLabel"),
    {
      name: "variant",
      type: '"card" | "plain"',
      default: '"card"',
      description: "dsPropQrCodeVariant",
    },
    {
      name: "showValue / showLabel",
      type: "boolean",
      default: "true",
      description: "dsPropQrCodeShow",
    },
  ],
  related: ["button"],
};

function RowActionsDemo() {
  const { t } = useLocale();
  const [names, setNames] = useState(() => SAMPLE_PEOPLE.slice(0, 3).map((person) => person.name));
  const [editing, setEditing] = useState<number | null>(null);
  const editorId = (index: number) => `ds-row-name-${index}`;
  const actionsFor = (index: number): RowAction[] => [
    {
      id: "edit",
      label: t("designSystemSampleEdit"),
      icon: <PencilIcon aria-hidden="true" />,
      inline: true,
      editorId: editorId(index),
      onSelect: () => setEditing(index),
    },
    {
      id: "delete",
      label: t("deleteAction"),
      icon: <TrashIcon aria-hidden="true" />,
      destructive: true,
      onSelect: () => {},
    },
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
        {SAMPLE_PEOPLE.slice(0, 3).map((person, index) => (
          <TableRow key={person.id}>
            <TableCell>
              {editing === index ? (
                <InlineTextForm
                  id={editorId(index)}
                  label={t("name")}
                  value={names[index]}
                  onSave={async (next) => {
                    setNames((current) => current.map((n, i) => (i === index ? (next ?? n) : n)));
                    return true;
                  }}
                  onClose={() => setEditing(null)}
                />
              ) : (
                names[index]
              )}
            </TableCell>
            <TableCell>
              <RowActions actions={actionsFor(index)} menuLabel={t("designSystemSampleMore")} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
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
  props: [
    requiredProp("actions", "RowAction[]", "dsPropRowActionsActions"),
    { name: "actions[].inline", type: "boolean", description: "dsPropRowActionsInline" },
    { name: "actions[].editorId", type: "string", description: "dsPropRowActionsEditorId" },
    { name: "actions[].destructive", type: "boolean", description: "dsPropRowActionsDestructive" },
    { name: "menuLabel", type: "string", description: "dsPropRowActionsMenuLabel" },
    {
      name: "revealOnRowHover",
      type: "boolean",
      default: "false",
      description: "dsPropRowActionsReveal",
    },
  ],
  guidelines: [textGuideline("dsDocRowActionsDo1", "dsDocRowActionsDont1")],
  related: ["dropdown-menu", "icon-button", "table-add-row"],
};

function AddRowDemo() {
  const { t } = useLocale();
  const [drafting, setDrafting] = useState(false);
  return (
    <Table>
      <TableBody>
        {SAMPLE_PEOPLE.slice(0, 2).map((person) => (
          <TableRow key={person.id}>
            <TableCell>{person.name}</TableCell>
          </TableRow>
        ))}
        {drafting ? (
          <TableDraftRow onSave={() => setDrafting(false)} onCancel={() => setDrafting(false)}>
            <TableDraftCell>
              <Input aria-label={t("name")} autoFocus />
            </TableDraftCell>
          </TableDraftRow>
        ) : (
          <TableAddRow label={t("addAction")} colSpan={2} onClick={() => setDrafting(true)} />
        )}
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
  props: [
    requiredProp(
      "label / colSpan / onClick",
      "string / number / () => void",
      "dsPropTableAddRowButton",
    ),
    { name: "empty", type: "boolean", description: "dsPropTableAddRowEmpty" },
    requiredProp("TableDraftRow onSave / onCancel", "() => void", "dsPropTableAddRowDraft"),
    {
      name: "TableDraftRow saving / ready",
      type: "boolean",
      description: "dsPropTableAddRowSaving",
    },
  ],
  related: ["row-actions", "empty-state"],
};

export const MARKDOWN_DOC: ComponentDoc = {
  purpose: "dsDocMarkdownPurpose",
  usage: "dsDocMarkdownUsage",
  accessibility: "dsDocMarkdownA11y",
  preview: (
    <Preview className="block">
      <Markdown>
        {
          "**Welcome.** Doors open at 9:00.\n\n- Bring a charger\n- Check in at the desk\n\nSee [the schedule](https://example.com)."
        }
      </Markdown>
      <LinkifiedText
        text="Rules at https://example.com/rules apply."
        className="mt-4 block text-sm"
      />
    </Preview>
  ),
  props: [
    requiredProp("children", "string", "dsPropMarkdownChildren"),
    requiredProp("LinkifiedText text", "string", "dsPropMarkdownLinkified"),
  ],
  related: ["markdown-field", "textarea"],
};

function RecordsDemo() {
  const { t } = useLocale();
  const people = SAMPLE_PEOPLE.slice(0, 3);
  return (
    <div className="space-y-4">
      <SectionRecords
        query={{ data: people, error: null, refetch: () => {} }}
        failure={t("designSystemSampleError")}
        empty={<p>{t("designSystemSampleEmpty")}</p>}
      >
        {(rows) => (
          <ul>
            {rows.map((person) => (
              <li key={person.id}>{person.name}</li>
            ))}
          </ul>
        )}
      </SectionRecords>
      <Separator />
      <SectionRecords
        query={{ data: [], error: null, refetch: () => {} }}
        failure={t("designSystemSampleError")}
        empty={<p className="text-muted-foreground">{t("designSystemSampleEmpty")}</p>}
      >
        {() => null}
      </SectionRecords>
    </div>
  );
}

export const SECTION_RECORDS_DOC: ComponentDoc = {
  purpose: "dsDocSectionRecordsPurpose",
  usage: "dsDocSectionRecordsUsage",
  accessibility: "dsDocSectionRecordsA11y",
  preview: (
    <Preview className="block">
      <RecordsDemo />
    </Preview>
  ),
  props: [
    requiredProp("query", "{ data, error, refetch }", "dsPropSectionRecordsQuery"),
    requiredProp("failure", "string", "dsPropSectionRecordsFailure"),
    requiredProp("empty", "ReactNode", "dsPropSectionRecordsEmpty"),
    requiredProp("children", "(rows) => ReactNode", "dsPropSectionRecordsChildren"),
  ],
  guidelines: [textGuideline("dsDocSectionRecordsDo1", "dsDocSectionRecordsDont1")],
  related: ["skeleton", "empty-state", "stale-data-notice"],
};

function ChartPanelDemo({ empty = false, tone }: { empty?: boolean; tone?: PanelTone }) {
  const { t } = useLocale();
  const [type, setType] = useState<"bar" | "pie" | "line">("bar");
  const title = t("designSystemSampleByRole");
  return (
    <ChartPanel
      title={title}
      tone={tone}
      state={
        tone && tone !== "neutral" ? (
          <StatusBadge tone={tone}>{t("designSystemSampleStatus")}</StatusBadge>
        ) : undefined
      }
      empty={empty ? t("noDistributionData") : null}
      types={[
        { value: "bar", label: t("chartTypeBar") },
        { value: "pie", label: t("chartTypePie") },
        { value: "line", label: t("chartTypeLine") },
      ]}
      type={type}
      onTypeChange={(next) => setType(next as typeof type)}
      onExport={() => {}}
      className="w-full max-w-md"
    >
      <StatsChart data={SAMPLE_BY_ROLE} type={type} title={title} />
    </ChartPanel>
  );
}

export const CHART_PANEL_DOC: ComponentDoc = {
  purpose: "dsDocChartPanelPurpose",
  usage: "dsDocChartPanelUsage",
  accessibility: "dsDocChartPanelA11y",
  preview: (
    <Preview>
      <ChartPanelDemo />
    </Preview>
  ),
  variantNotes: [
    { label: "neutral", text: "dsDocChartPanelToneNeutral" },
    {
      label: PANEL_TONES.filter((tone) => tone !== "neutral").join(", "),
      text: "dsDocChartPanelTone",
    },
  ],
  variants: (
    <Preview>
      {PANEL_TONES.filter((tone) => tone !== "neutral").map((tone) => (
        <ChartPanelDemo key={tone} tone={tone} />
      ))}
    </Preview>
  ),
  states: (
    <Preview>
      <ChartPanelDemo empty />
    </Preview>
  ),
  props: [
    requiredProp("title", "string", "dsPropChartPanelTitle"),
    { name: "state", type: "ReactNode", description: "dsPropChartPanelState" },
    {
      name: "tone",
      type: union(PANEL_TONES.map((tone) => `"${tone}"`)),
      default: '"neutral"',
      description: "dsPropChartPanelTone",
    },
    {
      name: "types, type, onTypeChange",
      type: "ChartPanelType[]",
      description: "dsPropChartPanelTypes",
    },
    { name: "series", type: "{ name; shown; toggle }[]", description: "dsPropChartPanelSeries" },
    { name: "onExport", type: "() => void", description: "dsPropChartPanelExport" },
    { name: "empty", type: "string | null", description: "dsPropChartPanelEmpty" },
    { name: "children", type: "ReactNode", description: "dsPropChartPanelChildren" },
  ],
  guidelines: [textGuideline("dsDocChartPanelDo1", "dsDocChartPanelDont1")],
  related: ["dropdown-menu", "empty-state", "status-badge"],
};
