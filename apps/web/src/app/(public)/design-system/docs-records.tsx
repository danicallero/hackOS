"use client";

import { ClockCounterClockwiseIcon } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { ExpandableText } from "@/components/common/expandable-text";
import { FigureList } from "@/components/common/figure-list";
import { MobileFacts, MobileLinkRow, MobileRow } from "@/components/common/mobile-row";
import { PersonCell } from "@/components/common/person-cell";
import type { RowAction } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import {
  type VersionHistoryEntry,
  VersionHistoryPanel,
} from "@/components/common/version-history-panel";
import { IconButton } from "@/components/ui/icon-button";
import { Switch } from "@/components/ui/switch";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { useDemoRows } from "./demo-rows";
import { booleanProp, type ComponentDoc, MatrixRow, Preview, prop, requiredProp } from "./doc-kit";
import { PersonEditor } from "./list-specimens";
import {
  designSystemHref,
  SAMPLE_BY_ROLE,
  SAMPLE_PEOPLE,
  SAMPLE_ROLE_LABELS,
  type SamplePerson,
} from "./samples";

const [ADA, GRACE] = SAMPLE_PEOPLE;
const PERSON_SIZES = ["sm", "default", "md", "lg"] as const;
type PersonSize = (typeof PERSON_SIZES)[number];

function PersonExtras() {
  const { t } = useLocale();
  return (
    <PersonCell
      userId={GRACE.id}
      name={GRACE.name}
      image={null}
      presenceLabel={t("designSystemSampleOnline")}
      aside={<StatusBadge tone="success">{t("confirmed")}</StatusBadge>}
    />
  );
}

function PersonFacts({ crowded = false }: { crowded?: boolean }) {
  const { t } = useLocale();
  const role = t(SAMPLE_ROLE_LABELS[ADA.role]);
  return (
    <div className="text-sm">
      <PersonCell
        userId={ADA.id}
        name={ADA.name}
        image={null}
        meta={crowded ? `${ADA.email}, ${role}, ${t("confirmed")}` : ADA.email}
      />
    </div>
  );
}

export const PERSON_CELL_DOC: ComponentDoc = {
  purpose: "dsDocPersonCellPurpose",
  usage: "dsDocPersonCellUsage",
  accessibility: "dsDocPersonCellA11y",
  playground: (values) => (
    <div className="w-56 text-sm">
      <PersonCell
        userId={ADA.id}
        name={`${ADA.name}, ${GRACE.name}, ${ADA.name}`}
        image={null}
        meta={ADA.email}
        size={values.size as PersonSize}
        wrap={values.wrap === true}
      />
    </div>
  ),
  preview: (
    <Preview className="text-sm">
      <PersonCell userId={ADA.id} name={ADA.name} image={null} meta={ADA.email} />
      <PersonCell userId={GRACE.id} name={GRACE.name} image={null} />
    </Preview>
  ),
  variants: (
    <Preview className="block text-sm">
      <MatrixRow label="presenceLabel, aside">
        <PersonExtras />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("userId", "string | number", "dsPropPersonCellPerson"),
    requiredProp("name", "string", "dsPropPersonCellName"),
    requiredProp("image", "string | null", "dsPropPersonCellImage"),
    prop("meta", "ReactNode", "dsPropPersonCellMeta"),
    prop("aside", "ReactNode", "dsPropPersonCellAside"),
    {
      name: "size",
      type: '"sm" | "default" | "md" | "lg"',
      default: '"default"',
      values: PERSON_SIZES,
      description: "dsPropPersonCellSize",
    },
    booleanProp("wrap", "dsPropPersonCellWrap"),
    prop("presenceLabel", "string", "dsPropUserAvatarPresence"),
    prop("avatarClassName", "string", "dsPropPersonCellAvatarClass"),
  ],
  guidelines: [
    {
      do: { text: "dsDocPersonCellDo1", demo: <PersonFacts /> },
      dont: { text: "dsDocPersonCellDont1", demo: <PersonFacts crowded /> },
    },
  ],
  related: ["user-avatar", "company-mark", "mobile-row", "data-table"],
};

const SWATCHES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4"];

function RoleFigures({
  swatch = false,
  ...props
}: Partial<React.ComponentProps<typeof FigureList>> & { swatch?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-xs">
      <FigureList
        {...props}
        items={SAMPLE_BY_ROLE.map(({ label, n }, index) => ({
          label: t(SAMPLE_ROLE_LABELS[label]),
          value: n,
          swatch: swatch ? SWATCHES[index] : undefined,
        }))}
      />
    </div>
  );
}

function MixedFigures() {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-xs">
      <FigureList
        items={[
          { label: t("projects"), value: 64 },
          { label: t("email"), value: ADA.email },
        ]}
      />
    </div>
  );
}

export const FIGURE_LIST_DOC: ComponentDoc = {
  purpose: "dsDocFigureListPurpose",
  usage: "dsDocFigureListUsage",
  accessibility: "dsDocFigureListA11y",
  preview: (
    <Preview>
      <RoleFigures />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-6">
      <MatrixRow label="swatch">
        <RoleFigures swatch />
      </MatrixRow>
      <MatrixRow label="sm">
        <RoleFigures size="sm" />
      </MatrixRow>
      <MatrixRow label="sm, divided">
        <RoleFigures size="sm" divided />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("items", "Figure[]", "dsPropFigureListItems"),
    requiredProp("items[].label", "ReactNode", "dsPropFigureListLabel"),
    requiredProp("items[].value", "ReactNode", "dsPropFigureListValue"),
    prop("items[].swatch", "string", "dsPropFigureListSwatch"),
    prop("items[].id", "string", "dsPropFigureListId"),
    prop("size", '"default" | "sm"', "dsPropFigureListSize", '"default"'),
    prop("divided", "boolean", "dsPropFigureListDivided"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocFigureListDo1", demo: <RoleFigures /> },
      dont: { text: "dsDocFigureListDont1", demo: <MixedFigures /> },
    },
  ],
  related: ["property-list", "chart-panel", "kpi-strip"],
};

function FactsRow({ labelled = true, stacked = false }: { labelled?: boolean; stacked?: boolean }) {
  const { t } = useLocale();
  const items = [
    { id: "role", label: t("colRole"), value: t(SAMPLE_ROLE_LABELS[ADA.role]) },
    { id: "projects", label: t("projects"), value: 2 },
    { id: "email", label: t("email"), value: ADA.email },
  ];
  return (
    <div className="w-full max-w-sm">
      <MobileLinkRow title={ADA.name} href={designSystemHref("record")}>
        {labelled ? (
          <MobileFacts items={items} className={stacked ? "flex-col" : undefined} />
        ) : (
          items.map((item) => <span key={item.id}>{item.value}</span>)
        )}
      </MobileLinkRow>
    </div>
  );
}

export const MOBILE_FACTS_DOC: ComponentDoc = {
  purpose: "dsDocMobileFactsPurpose",
  usage: "dsDocMobileFactsUsage",
  accessibility: "dsDocMobileFactsA11y",
  preview: (
    <Preview>
      <FactsRow />
    </Preview>
  ),
  props: [
    requiredProp("items", "{ id, label, value }[]", "dsPropMobileFactsItems"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocMobileFactsDo1", demo: <FactsRow /> },
      dont: { text: "dsDocMobileFactsDont1", demo: <FactsRow stacked /> },
    },
    {
      do: { text: "dsDocMobileFactsDo2", demo: <FactsRow /> },
      dont: { text: "dsDocMobileFactsDont2", demo: <FactsRow labelled={false} /> },
    },
  ],
  related: ["mobile-row", "data-table", "property-list"],
};

function ExpandableTextDemo({ lines, text }: { lines?: 3 | 4; text?: MessageKey }) {
  const { t } = useLocale();
  return (
    <div className="w-full max-w-md">
      <ExpandableText text={t(text ?? "designSystemSampleLongText")} lines={lines} />
    </div>
  );
}

export const EXPANDABLE_TEXT_DOC: ComponentDoc = {
  purpose: "dsDocExpandableTextPurpose",
  usage: "dsDocExpandableTextUsage",
  accessibility: "dsDocExpandableTextA11y",
  preview: (
    <Preview>
      <ExpandableTextDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MatrixRow label={"lines={4}"}>
        <ExpandableTextDemo lines={4} />
      </MatrixRow>
      <MatrixRow label={"text < 240"}>
        <ExpandableTextDemo text="designSystemSampleInfoBody" />
      </MatrixRow>
    </Preview>
  ),
  props: [
    requiredProp("text", "string", "dsPropExpandableTextText"),
    prop("lines", "3 | 4", "dsPropExpandableTextLines", "3"),
  ],
  guidelines: [
    { do: { text: "dsDocExpandableTextDo1" }, dont: { text: "dsDocExpandableTextDont1" } },
  ],
  related: ["markdown", "collapsible", "limited-section"],
};

function MobileRowDemo() {
  const { t } = useLocale();
  const { rows, remove, update } = useDemoRows(SAMPLE_PEOPLE.slice(0, 3));
  const [edited, setEdited] = useState<SamplePerson | null>(null);
  const [open, setOpen] = useState(false);
  const actions = (person: SamplePerson): RowAction[] => [
    {
      id: "edit",
      label: t("designSystemSampleEdit"),
      icon: <PencilSimpleIcon aria-hidden="true" />,
      onSelect: () => {
        setEdited(person);
        setOpen(true);
      },
    },
    {
      id: "delete",
      label: t("deleteAction"),
      icon: <TrashIcon aria-hidden="true" />,
      destructive: true,
      onSelect: () => remove([person.id]),
    },
  ];
  return (
    <div className="w-full max-w-sm divide-y">
      {rows.map((person) => (
        <MobileRow key={person.id} title={person.name} name={person.name} actions={actions(person)}>
          <span>{t(SAMPLE_ROLE_LABELS[person.role])}</span>
          <span>{person.email}</span>
        </MobileRow>
      ))}
      <PersonEditor
        key={edited?.id}
        person={edited}
        open={open}
        onClose={() => setOpen(false)}
        onSave={(change) => edited && update(edited.id, change)}
      />
    </div>
  );
}

function MobileRowVariants() {
  const { t } = useLocale();
  const [present, setPresent] = useState(true);
  const avatar = (
    <UserAvatar name={GRACE.name} userId={GRACE.id} image={null} decorative className="size-8" />
  );
  const variants = [
    { name: "leading", row: <MobileRow title={GRACE.name} name={GRACE.name} leading={avatar} /> },
    {
      name: "control",
      row: (
        <MobileRow
          title={GRACE.name}
          name={GRACE.name}
          control={
            <Switch
              aria-label={`${t("present")}: ${GRACE.name}`}
              checked={present}
              onCheckedChange={setPresent}
            />
          }
        />
      ),
    },
    {
      name: "trailing",
      row: (
        <MobileRow
          title={GRACE.name}
          name={GRACE.name}
          trailing={<StatusBadge tone="success">{t("confirmed")}</StatusBadge>}
        />
      ),
    },
    {
      name: "MobileLinkRow",
      row: (
        <MobileLinkRow title={GRACE.name} leading={avatar} href={designSystemHref("record")}>
          <span>{t(SAMPLE_ROLE_LABELS[GRACE.role])}</span>
        </MobileLinkRow>
      ),
    },
  ];
  return (
    <div className="space-y-3">
      {variants.map(({ name, row }) => (
        <MatrixRow key={name} label={name}>
          <div className="w-full max-w-sm">{row}</div>
        </MatrixRow>
      ))}
    </div>
  );
}

export const MOBILE_ROW_DOC: ComponentDoc = {
  purpose: "dsDocMobileRowPurpose",
  usage: "dsDocMobileRowUsage",
  accessibility: "dsDocMobileRowA11y",
  preview: (
    <Preview>
      <MobileRowDemo />
    </Preview>
  ),
  variants: (
    <Preview className="block">
      <MobileRowVariants />
    </Preview>
  ),
  props: [
    requiredProp("title", "ReactNode", "dsPropMobileRowTitle"),
    requiredProp("name", "string", "dsPropMobileRowName"),
    requiredProp("MobileLinkRow title", "ReactNode", "dsPropMobileRowTitle"),
    prop("actions", "RowAction[]", "dsPropMobileRowActions"),
    prop("control", "ReactNode", "dsPropMobileRowControl"),
    prop("leading", "ReactNode", "dsPropMobileRowLeading"),
    prop("trailing", "ReactNode", "dsPropMobileRowTrailing"),
    prop("children", "ReactNode", "dsPropMobileRowChildren"),
    prop("MobileLinkRow href", "string", "dsPropMobileRowLink"),
    prop("MobileLinkRow onOpen", "() => void", "dsPropMobileRowOpen"),
    prop("MobileLinkRow leading", "ReactNode", "dsPropMobileRowLeading"),
    prop("MobileLinkRow control", "ReactNode", "dsPropMobileRowLinkControl"),
    prop("MobileLinkRow children", "ReactNode", "dsPropMobileRowChildren"),
  ],
  guidelines: [{ do: { text: "dsDocMobileRowDo1" }, dont: { text: "dsDocMobileRowDont1" } }],
  related: ["data-table", "mobile-facts", "row-actions", "page-row", "user-avatar"],
};

type HistoryState = "ready" | "loading" | "empty" | "error";

function HistoryDemo({ start = "ready" }: { start?: HistoryState }) {
  const { t } = useLocale();
  const [state, setState] = useState(start);
  const [older, setOlder] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [restored, setRestored] = useState<VersionHistoryEntry[]>([]);
  const title = t("titleLabel");
  const entry = (
    id: number,
    before: string,
    after: string,
    extra: Partial<VersionHistoryEntry> = {},
  ): VersionHistoryEntry => ({
    id,
    title: t("designSystemSampleTitleChanged"),
    createdAt: `2027-02-${String(8 + id).padStart(2, "0")}T10:00:00Z`,
    author: ADA.name,
    changes: [{ field: title, before, after }],
    restorable: true,
    ...extra,
  });
  const entries = [
    ...restored,
    entry(4, "Open Campus", "Open Campus 2", { restorable: restored.length > 0 }),
    entry(3, "Campus", "Open Campus"),
    ...(older
      ? [
          entry(1, "", "", {
            title: t("created"),
            author: GRACE.name,
            changes: [],
            initial: true,
            restorable: false,
          }),
        ]
      : []),
  ];
  const wait = () => new Promise((resolve) => setTimeout(resolve, 600));
  return (
    <div className="w-fit">
      <VersionHistoryPanel
        entries={state === "ready" ? entries : state === "empty" ? [] : null}
        loading={state === "loading"}
        error={state === "error" ? <p>{t("designSystemSampleHistoryFailed")}</p> : undefined}
        onRetry={async () => {
          setState("loading");
          await wait();
          setState("ready");
        }}
        onRestore={async (version) => {
          await wait();
          setRestored((current) => [
            {
              ...version,
              id: 100 + current.length,
              title: t("designSystemSampleRestored"),
              author: GRACE.name,
              createdAt: "2027-02-20T10:00:00Z",
              restorable: false,
              changes: [
                {
                  field: title,
                  before: entries[0].changes[0].after,
                  after: version.changes[0].after,
                },
              ],
            },
            ...current.map((older) => ({ ...older, restorable: true })),
          ]);
        }}
        onLoadMore={
          older
            ? undefined
            : async () => {
                setLoadingMore(true);
                await wait();
                setLoadingMore(false);
                setOlder(true);
              }
        }
        loadingMore={loadingMore}
        restoreWarning={t("designSystemSampleRestoreWarning")}
        description={t("designSystemSampleRestoreBody")}
        recordName="Open Campus"
        trigger={
          <IconButton variant="outline" label={t("versionHistory")}>
            <ClockCounterClockwiseIcon aria-hidden="true" />
          </IconButton>
        }
      />
    </div>
  );
}

export const VERSION_HISTORY_DOC: ComponentDoc = {
  purpose: "dsDocVersionHistoryPurpose",
  usage: "dsDocVersionHistoryUsage",
  accessibility: "dsDocVersionHistoryA11y",
  preview: (
    <Preview>
      <HistoryDemo />
    </Preview>
  ),
  states: (
    <Preview className="block space-y-3">
      {(["loading", "error", "empty"] as const).map((state) => (
        <MatrixRow key={state} label={state}>
          <HistoryDemo start={state} />
        </MatrixRow>
      ))}
    </Preview>
  ),
  props: [
    requiredProp("entries", "VersionHistoryEntry[] | null", "dsPropVersionHistoryEntries"),
    prop("entries[].initial", "boolean", "dsPropVersionHistoryInitial"),
    requiredProp("entries[].restorable", "boolean", "dsPropVersionHistoryRestorable"),
    prop("entries[].note", "string", "dsPropVersionHistoryNote"),
    requiredProp("loading", "boolean", "dsPropVersionHistoryLoading"),
    prop("error", "ReactNode", "dsPropVersionHistoryError"),
    prop("onRetry", "() => void", "dsPropVersionHistoryRetry"),
    requiredProp(
      "onRestore",
      "(entry, idempotencyKey: string) => Promise<void>",
      "dsPropVersionHistoryRestore",
    ),
    requiredProp("description", "string", "dsPropVersionHistoryDescription"),
    prop("restoreWarning", "string", "dsPropVersionHistoryWarning"),
    requiredProp("recordName", "string", "dsPropVersionHistoryRecordName"),
    prop("onLoadMore", "() => void", "dsPropVersionHistoryMore"),
    { ...booleanProp("loadingMore", "dsPropVersionHistoryLoadingMore"), fixed: true },
    requiredProp("trigger", "ReactNode", "dsPropVersionHistoryTrigger"),
  ],
  guidelines: [
    { do: { text: "dsDocVersionHistoryDo1" }, dont: { text: "dsDocVersionHistoryDont1" } },
  ],
  related: ["side-panel-editor", "inline-confirm", "save-status"],
};
