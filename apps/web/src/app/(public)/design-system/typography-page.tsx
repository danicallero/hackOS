"use client";

import type { ReactNode } from "react";
import { CountChip } from "@/components/common/count-chip";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Code, DocSection, DoDont, useComputedValue } from "./doc-kit";

export const TYPES = [
  "type-page-title",
  "type-section-title",
  "type-subheading",
  "type-row-title",
  "type-label",
  "type-meta",
  "type-figure",
  "type-prose",
] as const;

/** What each style is for, on the words it carries in the app. */
const STYLES: readonly { name: string; use: MessageKey; sample: MessageKey | { text: string } }[] =
  [
    { name: "type-page-title", use: "dsUseTypePageTitle", sample: { text: "Open Campus" } },
    { name: "type-section-title", use: "dsUseTypeSectionTitle", sample: "designSystemSampleTeam" },
    {
      name: "type-subheading",
      use: "dsUseTypeSubheading",
      sample: "designSystemSampleDescription",
    },
    { name: "type-row-title", use: "dsUseTypeRowTitle", sample: { text: "Ada Lovelace" } },
    { name: "text-sm", use: "dsUseTextBody", sample: "designSystemSampleSentence" },
    { name: "type-label", use: "dsUseTypeLabel", sample: "statusColumn" },
    { name: "type-meta", use: "dsUseTypeMeta", sample: "designSystemSampleEdited" },
    { name: "text-xs", use: "dsUseTextXs", sample: { text: "ada@example.com" } },
    { name: "type-figure", use: "dsUseTypeFigure", sample: { text: "1.284" } },
    { name: "type-figure text-4xl", use: "dsUseTypeFigureLarge", sample: { text: "12:45" } },
    { name: "type-prose", use: "dsUseTypeProse", sample: "designSystemSampleLongText" },
  ];

/** `[utility, token]`, smallest first. */
export const SIZES = [
  ["text-xs", "--font-size-small"],
  ["text-sm", "--font-size-body"],
  ["text-base", "--font-size-section-title"],
  ["text-2xl", "--font-size-page-title"],
  ["text-4xl", "--font-size-figure"],
] as const;

/** Named by `dsTypeSizesNote`. */
export const POSTERS = ["text-5xl", "text-6xl", "text-7xl"] as const;

const FAMILIES = [
  ["font-sans", "Inter", "dsUseFontSans"],
  ["font-display", "Arvo", "dsUseFontDisplay"],
  ["font-mono", "Geist Mono", "dsUseFontMono"],
] as const;

const WEIGHTS: Record<string, MessageKey> = {
  "400": "designSystemWeightRegular",
  "500": "designSystemWeightMedium",
  "600": "designSystemWeightSemibold",
};

/** A title is never a heading here: the page keeps its own outline. */
function Together() {
  const { t } = useLocale();
  return (
    <div inert className="space-y-4 rounded-surface border p-(--inset-overlay)">
      <div className="space-y-1">
        <p className="type-page-title">Open Campus</p>
        <p className="type-meta">{t("designSystemSampleEdited")}</p>
      </div>
      <p className="max-w-prose text-sm text-pretty">{t("designSystemSampleLongText")}</p>
      <div className="space-y-3">
        <p className="heading-pair type-section-title border-b pb-2">
          {t("designSystemSampleTeam")}
          <CountChip>2</CountChip>
        </p>
        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {["Ada Lovelace", "Grace Hopper"].map((name) => (
            <div key={name}>
              <dt className="type-row-title">{name}</dt>
              <dd className="type-meta">{`${name.split(" ")[0]?.toLowerCase()}@example.com`}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

function StyleRow({ name, use, children }: { name: string; use: MessageKey; children: ReactNode }) {
  const { t } = useLocale();
  const [ref, value] = useComputedValue(["fontSize", "lineHeight", "fontWeight"]);
  const [size = "", leading = "", weight = ""] = value.split(", ");
  return (
    <li className="grid gap-x-8 gap-y-3 py-5 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-1 text-sm">
        <p>{t(use)}</p>
        <p className="text-muted-foreground">
          <Code>{name}</Code>
        </p>
        <p className="text-muted-foreground tabular-nums">
          {value &&
            `${Number.parseFloat(size)}/${Number.parseFloat(leading)} px, ${t(WEIGHTS[weight] ?? "designSystemWeightRegular")}`}
        </p>
      </div>
      <div className="min-w-0 self-center">
        <div ref={ref} className={cn(name, "text-pretty wrap-anywhere")}>
          {children}
        </div>
      </div>
    </li>
  );
}

function SizeStep({ utility, token }: { utility: string; token: string }) {
  const [ref, value] = useComputedValue("fontSize");
  return (
    <li className="space-y-1">
      <div ref={ref} aria-hidden="true" className={cn(utility, "leading-none")}>
        Ag
      </div>
      <p className="text-sm tabular-nums">{Number.parseFloat(value) || 0} px</p>
      <p className="text-muted-foreground">
        <Code>{utility}</Code>
      </p>
      <p className="text-muted-foreground">
        <Code>{token}</Code>
      </p>
    </li>
  );
}

function Figures({ aligned }: { aligned?: boolean }) {
  return (
    <div className={cn("text-right text-sm", aligned && "tabular-nums")}>
      {["1.118,10", "904,75", "2.071,11"].map((amount) => (
        <p key={amount}>{amount} €</p>
      ))}
    </div>
  );
}

function Hierarchy({ flat }: { flat?: boolean }) {
  const { t } = useLocale();
  return (
    <div className="space-y-1">
      <p className={flat ? "type-section-title" : "type-page-title"}>Open Campus</p>
      <p className={flat ? "type-section-title" : "type-meta"}>{t("designSystemSampleEdited")}</p>
    </div>
  );
}

/** H72 */
export function TypographyPage() {
  const { t } = useLocale();
  return (
    <div className="space-y-8">
      <DocSection id="together" title="designSystemTypeTogether">
        <Together />
      </DocSection>
      <DocSection id="styles" title="designSystemTypeTitle">
        <ul className="divide-y divide-border border-b border-border">
          {STYLES.map(({ name, use, sample }) => (
            <StyleRow key={name} name={name} use={use}>
              {typeof sample === "string" ? t(sample) : sample.text}
            </StyleRow>
          ))}
        </ul>
      </DocSection>
      <DocSection id="sizes" title="designSystemTypeSizes">
        <ul className="flex flex-wrap items-end gap-x-8 gap-y-6">
          {SIZES.map(([utility, token]) => (
            <SizeStep key={utility} utility={utility} token={token} />
          ))}
        </ul>
        <p className="type-meta max-w-prose text-pretty">{t("dsTypeSizesNote")}</p>
      </DocSection>
      <DocSection id="families" title="designSystemTypeFamilies">
        <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-3">
          {FAMILIES.map(([utility, face, use]) => (
            <li key={utility} className="min-w-0 space-y-2">
              <p className={cn(utility, "text-4xl")}>{face}</p>
              <p aria-hidden="true" className={cn(utility, "text-base wrap-anywhere")}>
                AaBbCcDdEeGgQqRr ñçáü 0123456789
              </p>
              <p className="text-sm">{t(use)}</p>
              <p className="text-muted-foreground">
                <Code>{utility}</Code>
              </p>
            </li>
          ))}
        </ul>
      </DocSection>
      <DocSection id="guidelines" title="designSystemSecGuidelines">
        <DoDont
          items={[
            {
              do: { text: "dsTypeHierarchyDo", demo: <Hierarchy /> },
              dont: { text: "dsTypeHierarchyDont", demo: <Hierarchy flat /> },
            },
            {
              do: { text: "dsTypeFiguresDo", demo: <Figures aligned /> },
              dont: { text: "dsTypeFiguresDont", demo: <Figures /> },
            },
          ]}
        />
      </DocSection>
      <DocSection id="title-count" title="designSystemTitleCount">
        <div className="heading-pair relative w-fit">
          <span className="type-page-title [text-box:trim-both_cap_alphabetic]">
            {t("designSystemSamplePeople")}
          </span>
          <CountChip>18</CountChip>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--title-x-centre)-0.5px)] h-px bg-destructive"
          />
        </div>
      </DocSection>
    </div>
  );
}
