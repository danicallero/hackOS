"use client";

import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise";
import { useId, useState } from "react";
import { SkeletonQrCode } from "@/components/common/qr-code";
import { SearchField } from "@/components/common/search-field";
import {
  SkeletonCardGrid,
  SkeletonCell,
  SkeletonChartPanel,
  SkeletonForm,
  SkeletonIdentity,
  SkeletonInline,
  SkeletonKpiStrip,
  SkeletonPage,
  SkeletonPageHeader,
  SkeletonProperties,
  SkeletonRecord,
  SkeletonRegion,
  SkeletonRows,
  SkeletonSection,
  SkeletonTile,
  SkeletonToolbar,
} from "@/components/common/skeletons";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useLocale } from "@/lib/i18n";
import {
  booleanProp,
  type ComponentDoc,
  MatrixRow,
  type PlaygroundValues,
  Preview,
  prop,
  requiredProp,
} from "./doc-kit";
import { SAMPLE_PEOPLE } from "./samples";
import { useDemoRequest } from "./use-demo-request";

const TEAM = SAMPLE_PEOPLE.slice(0, 3);

function TeamRows() {
  return (
    <ul className="divide-y border-y">
      {TEAM.map((person) => (
        <li key={person.id} className="list-row flex min-h-12 items-center text-sm">
          {person.name}
        </li>
      ))}
    </ul>
  );
}

function ReloadingTeam() {
  const { t } = useLocale();
  const [loading, load] = useDemoRequest();
  return (
    <div className="w-full max-w-sm space-y-3">
      <Button variant="outline" disabled={loading} onClick={() => load()}>
        <ArrowClockwiseIcon aria-hidden="true" />
        {t("refresh")}
      </Button>
      {loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={TEAM.length} framed />
        </SkeletonRegion>
      ) : (
        <TeamRows />
      )}
    </div>
  );
}

function SkeletonParts() {
  return (
    <Preview className="block space-y-6">
      <MatrixRow label="Skeleton">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="size-10 rounded-full" />
      </MatrixRow>
      <MatrixRow label="SkeletonRows">
        <div className="w-full">
          <SkeletonRows rows={2} meta trailing framed />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonSection">
        <div className="w-full space-y-4">
          <SkeletonSection>
            <SkeletonRows rows={1} compact />
          </SkeletonSection>
          <SkeletonSection prominent>
            <SkeletonRows rows={1} />
          </SkeletonSection>
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonIdentity">
        <div className="w-full">
          <SkeletonIdentity />
          <SkeletonIdentity centered avatar="size-24" lines={2} />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonTile">
        <SkeletonTile avatar="size-12" />
        <SkeletonTile avatar="size-12" />
      </MatrixRow>
      <MatrixRow label="SkeletonProperties">
        <div className="w-full">
          <SkeletonProperties rows={3} />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonForm">
        <div className="w-full">
          <SkeletonForm fields={2} />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonToolbar">
        <div className="w-full">
          <SkeletonToolbar filters={2} />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonPageHeader">
        <div className="w-full">
          <SkeletonPageHeader context />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonCell">
        <div className="w-40">
          <SkeletonCell meta />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonInline">
        <p className="text-sm">
          <SkeletonInline />
        </p>
      </MatrixRow>
      <MatrixRow label="SkeletonKpiStrip">
        <div className="w-full min-w-0">
          <SkeletonKpiStrip />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonChartPanel">
        <div className="w-full min-w-0">
          <SkeletonChartPanel />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonCardGrid">
        <div className="w-full min-w-0">
          <SkeletonCardGrid className="grid gap-4 sm:grid-cols-2" />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonQrCode">
        <SkeletonQrCode />
      </MatrixRow>
      <MatrixRow label="SkeletonRecord">
        <div className="w-full min-w-0">
          <SkeletonRecord aside={false} />
        </div>
      </MatrixRow>
      <MatrixRow label="SkeletonPage">
        <div className="w-full min-w-0">
          <SkeletonPage />
        </div>
      </MatrixRow>
    </Preview>
  );
}

function PeopleHeading() {
  const { t } = useLocale();
  return <p className="type-label">{t("designSystemSampleTeam")}</p>;
}

function LoadingList({ spinner }: { spinner?: boolean }) {
  return (
    <div className="w-full space-y-2">
      <PeopleHeading />
      {spinner ? <Spinner /> : <SkeletonRows rows={TEAM.length} framed />}
    </div>
  );
}

export const SKELETON_DOC: ComponentDoc = {
  purpose: "dsDocSkeletonPurpose",
  usage: "dsDocSkeletonUsage",
  related: ["spinner", "progress", "empty-state", "load-failure"],
  accessibility: "dsDocSkeletonA11y",
  preview: (
    <Preview>
      <ReloadingTeam />
    </Preview>
  ),
  variants: <SkeletonParts />,
  props: [
    prop("className", "string", "dsPropSkeletonClassname"),
    requiredProp("SkeletonRegion children", "ReactNode", "dsPropSkeletonRegionChildren"),
    prop("SkeletonRegion className", "string", "dsPropClassName"),
    prop("SkeletonRows rows", "number", "dsPropSkeletonRowsRows", "3"),
    booleanProp("SkeletonRows meta", "dsPropSkeletonRowsMeta"),
    booleanProp("SkeletonRows compact", "dsPropSkeletonRowsCompact"),
    booleanProp("SkeletonRows trailing", "dsPropSkeletonRowsTrailing"),
    booleanProp("SkeletonRows framed", "dsPropSkeletonRowsFramed"),
    booleanProp("SkeletonSection prominent", "dsPropSkeletonSectionProminent"),
    prop("SkeletonIdentity avatar", "string", "dsPropSkeletonIdentity", '"size-16"'),
    prop("SkeletonIdentity lines", "2 | 3", "dsPropSkeletonIdentityLines", "3"),
    booleanProp("SkeletonIdentity centered", "dsPropSkeletonIdentityCentered"),
    requiredProp("SkeletonTile avatar", "string", "dsPropSkeletonIdentity"),
    prop("SkeletonProperties rows", "number", "dsPropSkeletonPropertiesRows", "5"),
    prop("SkeletonForm fields", "number", "dsPropSkeletonFormFields", "3"),
    prop("SkeletonToolbar filters", "number", "dsPropSkeletonToolbarFilters", "1"),
    booleanProp("SkeletonPageHeader context", "dsPropSkeletonHeaderContext"),
    prop("SkeletonRecord aside", "boolean", "dsPropSkeletonRecordAside", "true"),
    booleanProp("SkeletonCell meta", "dsPropSkeletonCellMeta"),
    prop("SkeletonKpiStrip figures", "number", "dsPropSkeletonKpiFigures", "5"),
    prop("SkeletonCardGrid className", "string", "dsPropSkeletonGridClassname"),
    prop("SkeletonChartPanel className", "string", "dsPropClassName"),
    prop("SkeletonInline className", "string", "dsPropSkeletonClassname"),
  ],
  guidelines: [
    {
      do: { text: "dsDocSkeletonDo1", demo: <LoadingList /> },
      dont: { text: "dsDocSkeletonDont1", demo: <LoadingList spinner /> },
    },
  ],
};

function SearchWait() {
  const { t } = useLocale();
  const [query, setQuery] = useState("Ada");
  const [searching, search] = useDemoRequest();
  const matches = SAMPLE_PEOPLE.filter((person) =>
    person.name.toLowerCase().includes(query.trim().toLowerCase()),
  ).slice(0, 3);
  return (
    <div className="w-full max-w-sm space-y-3">
      <SearchField
        label={t("designSystemSampleSearch")}
        value={query}
        onValueChange={(value) => {
          setQuery(value);
          void search();
        }}
      />
      <div role="status" className="min-h-6 text-sm">
        {searching ? (
          <>
            <Spinner />
            <span className="sr-only">{t("loading")}</span>
          </>
        ) : (
          matches.map((person) => person.name).join(", ") || t("noMatches")
        )}
      </div>
    </div>
  );
}

function SpinnerAlone() {
  const { t } = useLocale();
  return <Spinner label={t("loading")} />;
}

export const SPINNER_DOC: ComponentDoc = {
  purpose: "dsDocSpinnerPurpose",
  usage: "dsDocSpinnerUsage",
  accessibility: "dsDocSpinnerA11y",
  preview: (
    <Preview>
      <SearchWait />
    </Preview>
  ),
  variants: (
    <Preview className="block space-y-3">
      {["size-3.5", "size-4", "size-6"].map((size) => (
        <MatrixRow key={size} label={size}>
          <Spinner className={size} />
        </MatrixRow>
      ))}
    </Preview>
  ),
  props: [
    prop("label", "string", "dsPropSpinnerLabel"),
    prop("className", "string", "dsPropSpinnerClassname", '"size-4"'),
  ],
  guidelines: [
    {
      do: { text: "dsDocSpinnerDo1", demo: <SearchWait /> },
      dont: { text: "dsDocSpinnerDont1", demo: <LoadingList spinner /> },
    },
    {
      rule: "dsRuleSpinnerLabel",
      why: "dsRuleSpinnerLabelWhy",
      do: { text: "dsRuleSpinnerLabelDo", demo: <SpinnerAlone /> },
      dont: { text: "dsRuleSpinnerLabelDont", demo: <Spinner /> },
    },
  ],
  related: ["skeleton", "progress", "button", "save-status"],
};

function SetupProgress({ value, max }: { value: number; max: number }) {
  const { t } = useLocale();
  const id = useId();
  return (
    <div className="w-full max-w-sm space-y-2">
      <div className="flex justify-between gap-3 text-sm">
        <span id={id}>{t("designSystemSampleAccountSetup")}</span>
        <span className="tabular-nums">{`${value} / ${max}`}</span>
      </div>
      <Progress value={value} max={max} aria-labelledby={id} />
    </div>
  );
}

function ProgressPreview() {
  const { t } = useLocale();
  const [step, setStep] = useState(2);
  return (
    <Preview className="block space-y-4">
      <SetupProgress value={step} max={5} />
      <div className="flex gap-2">
        <Button variant="outline" disabled={step === 5} onClick={() => setStep(step + 1)}>
          {t("next")}
        </Button>
        <Button variant="ghost" onClick={() => setStep(0)}>
          {t("designSystemReset")}
        </Button>
      </div>
    </Preview>
  );
}

function ProgressBar({ values }: { values?: PlaygroundValues }) {
  const { t } = useLocale();
  return (
    <Progress
      value={values && Number(values.value)}
      max={values && Number(values.max)}
      aria-label={t("designSystemSampleAccountSetup")}
      className="max-w-sm"
    />
  );
}

function RoomLevel() {
  const { t } = useLocale();
  return (
    <div className="w-full space-y-2">
      <p className="text-sm">{t("designSystemSampleCapacity")}</p>
      <Progress value={64} aria-label={t("designSystemSampleCapacity")} />
    </div>
  );
}

function BarHeights({ byHand = false }: { byHand?: boolean }) {
  const { t } = useLocale();
  const label = t("designSystemSampleAccountSetup");
  return (
    <div className="w-full space-y-4">
      <Progress value={40} aria-label={label} className={byHand ? "h-4" : undefined} />
      <Progress value={40} size="thin" aria-label={label} />
    </div>
  );
}

export const PROGRESS_DOC: ComponentDoc = {
  purpose: "dsDocProgressPurpose",
  usage: "dsDocProgressUsage",
  accessibility: "dsDocProgressA11y",
  playground: (values) => <ProgressBar values={values} />,
  preview: <ProgressPreview />,
  states: (
    <Preview className="block space-y-3">
      <MatrixRow label="0">
        <SetupProgress value={0} max={5} />
      </MatrixRow>
      <MatrixRow label="100%">
        <SetupProgress value={5} max={5} />
      </MatrixRow>
      <MatrixRow label="indeterminate">
        <ProgressBar />
      </MatrixRow>
    </Preview>
  ),
  props: [
    {
      name: "value",
      type: "number | null",
      values: ["40", "0", "100"],
      description: "dsPropProgressValue",
    },
    {
      name: "max",
      type: "number",
      values: ["100", "200"],
      default: "100",
      description: "dsPropProgressMax",
    },
    prop("size", '"default" | "thin"', "dsPropBarSize", '"default"'),
    prop("tone", '"default" | "warning" | "danger"', "dsPropProgressTone", '"default"'),
    prop("aria-label", "string", "dsPropProgressLabel"),
    prop("aria-labelledby", "string", "dsPropProgressLabelledby"),
    prop("className", "string", "dsPropClassName"),
  ],
  guidelines: [
    {
      do: { text: "dsDocProgressDo1", demo: <SetupProgress value={2} max={5} /> },
      dont: { text: "dsDocProgressDont1", demo: <RoomLevel /> },
    },
    {
      rule: "dsRuleBarHeight",
      why: "dsRuleBarHeightWhy",
      do: { text: "dsRuleBarHeightDo", demo: <BarHeights /> },
      dont: { text: "dsRuleBarHeightDont", demo: <BarHeights byHand /> },
    },
  ],
  related: ["meter", "spinner", "skeleton"],
};
