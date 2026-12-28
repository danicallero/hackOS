"use client";

import { SidebarSimpleIcon } from "@phosphor-icons/react/dist/csr/SidebarSimple";
import { Fragment, type ReactNode } from "react";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Surface } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Code, DocSection, DoDont } from "./doc-kit";
import {
  Note,
  Pixels,
  TokenExample,
  TokenExamples,
  TokenKey,
  type TokenUse,
} from "./foundation-kit";
import { SAMPLE_PEOPLE } from "./samples";

export const RHYTHM: readonly TokenUse[] = [
  { token: "--space-related", utility: "gap-(--space-related)", use: "dsUseSpaceRelated" },
  {
    token: "--space-within-section",
    utility: "gap-(--space-within-section)",
    use: "dsUseSpaceWithin",
  },
  {
    token: "--page-section-gap",
    utility: "space-y-(--page-section-gap)",
    use: "dsUseSpaceSection",
  },
  { token: "--column-gap", utility: "gap-x-(--column-gap)", use: "dsUseSpaceColumn" },
];

export const INSETS: readonly TokenUse[] = [
  { token: "--inset-compact", utility: 'Surface padding="compact"', use: "dsUseInsetCompact" },
  { token: "--inset-surface", utility: "Surface", use: "dsUseInsetSurface" },
  { token: "--inset-overlay", utility: "Modal, SidePanelEditor", use: "dsUseInsetOverlay" },
];

export const CONTROLS: readonly TokenUse[] = [
  { token: "--control-height-inline", utility: "h-control-xs", use: "dsUseControlInline" },
  { token: "--control-height-default", utility: "h-control", use: "dsUseControlDefault" },
  { token: "--control-height-prominent", utility: "h-control-lg", use: "dsUseControlProminent" },
  {
    token: "--control-height-textarea",
    utility: "min-h-(--control-height-textarea)",
    use: "dsUseControlTextarea",
  },
  { token: "--target-min", utility: "size-(--target-min)", use: "dsUseTargetMin" },
  { token: "--target-touch", utility: "touch-target", use: "dsUseTargetTouch" },
  {
    token: "--shell-trigger-room",
    utility: "pl-(--shell-trigger-room)",
    use: "dsUseShellTriggerRoom",
  },
];

const PAGE_WIDTHS: readonly TokenUse[] = [
  {
    token: "--page-width-content",
    utility: 'PageLayout width="content"',
    use: "dsUsePageContent",
  },
  {
    token: "--page-width-reading",
    utility: 'PageLayout width="reading"',
    use: "dsUsePageReading",
  },
  { token: "--page-width-record", utility: "RecordLayout", use: "dsUsePageRecord" },
  { token: "--page-width-form", utility: "FormColumns", use: "dsUsePageForm" },
];
const EDITOR_WIDTHS: readonly TokenUse[] = [
  { token: "--editor-width", utility: 'size="default"', use: "dsUseEditorDefault" },
  { token: "--editor-width-wide", utility: 'size="wide"', use: "dsUseEditorWide" },
  { token: "--editor-width-expanded", utility: 'size="expanded"', use: "dsUseEditorExpanded" },
];
const MODAL_WIDTHS: readonly TokenUse[] = [
  { token: "--modal-width-sm", utility: 'size="sm"', use: "dsUseModalSm" },
  { token: "--modal-width-md", utility: 'size="md"', use: "dsUseModalMd" },
  { token: "--modal-width-lg", utility: 'size="lg"', use: "dsUseModalLg" },
  { token: "--modal-width-xl", utility: 'size="xl"', use: "dsUseModalXl" },
];

export const WIDTHS = [...PAGE_WIDTHS, ...EDITOR_WIDTHS, ...MODAL_WIDTHS];

const GAP = "bg-warning/40 type-label leading-none tabular-nums text-foreground";

function BesideGap({ length }: { length: string }) {
  return (
    <Pixels length={length}>
      {(pixels) => (
        <span className={cn("relative self-stretch", GAP)} style={{ width: length }}>
          <span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap">
            {pixels} px
          </span>
        </span>
      )}
    </Pixels>
  );
}

function StackedGap({ length }: { length: string }) {
  return (
    <Pixels length={length}>
      {(pixels) => (
        <span
          className={cn("flex w-full items-center justify-center overflow-hidden", GAP)}
          style={{ height: length }}
        >
          {pixels} px
        </span>
      )}
    </Pixels>
  );
}

function SampleField({ label, value }: { label: MessageKey; value: string }) {
  const { t } = useLocale();
  return (
    <div className="space-y-2">
      <Label asChild>
        <span>{t(label)}</span>
      </Label>
      <Input readOnly aria-label={t(label)} value={value} />
    </div>
  );
}

function RhythmSample({ token }: { token: string }) {
  const { t } = useLocale();
  const person = SAMPLE_PEOPLE[0];
  const length = `var(${token})`;
  if (token === "--space-related")
    return (
      <div className="flex pt-5">
        <Button variant="outline">{t("cancel")}</Button>
        <BesideGap length={length} />
        <Button>{t("saveChanges")}</Button>
      </div>
    );
  if (token === "--space-within-section")
    return (
      <div className="w-full max-w-sm">
        <SampleField label="name" value={person.name} />
        <StackedGap length={length} />
        <SampleField label="email" value={person.email} />
      </div>
    );
  if (token === "--column-gap")
    return (
      <div className="flex w-full max-w-md pt-5">
        <div className="min-w-0 flex-1">
          <PageSection prominent title={t("designSystemSampleTeam")}>
            <p className="text-sm">{person.name}</p>
          </PageSection>
        </div>
        <BesideGap length={length} />
        <div className="min-w-0 flex-1">
          <PageSection prominent title={t("projects")}>
            <p className="text-sm">Open Campus</p>
          </PageSection>
        </div>
      </div>
    );
  return (
    <div className="w-full max-w-sm">
      <PageSection prominent title={t("designSystemSampleTeam")}>
        <p className="text-sm">{person.name}</p>
      </PageSection>
      <StackedGap length={length} />
      <PageSection prominent title={t("projects")}>
        <p className="text-sm">Open Campus</p>
      </PageSection>
    </div>
  );
}

function InsetSample({ token }: { token: string }) {
  const { t } = useLocale();
  const length = `var(${token})`;
  return (
    <Pixels length={length}>
      {(pixels) => (
        <>
          <div
            className="w-full max-w-56 rounded-surface border bg-warning/40"
            style={{ padding: length }}
          >
            <div className="bg-card text-sm">
              <p className="font-medium">Open Campus</p>
              <p className="text-muted-foreground">{t("designSystemSampleTeam")}</p>
            </div>
          </div>
          <span className="type-label tabular-nums">{pixels} px</span>
        </>
      )}
    </Pixels>
  );
}

function NestedSample({ swapped = false }: { swapped?: boolean }) {
  return (
    <Surface padding={swapped ? "compact" : "default"} className="w-full max-w-xs space-y-2">
      <p className="type-subheading">Open Campus</p>
      <Surface padding={swapped ? "spacious" : "compact"} className="bg-background text-sm">
        {SAMPLE_PEOPLE[0].name}
      </Surface>
    </Surface>
  );
}

const SCALE = [1, 2, 3, 4, 6, 8, 12];

function ScaleSample() {
  return (
    <ul inert className="flex flex-wrap gap-x-8 gap-y-4">
      {SCALE.map((step) => (
        <li key={step} className="space-y-2">
          <div className="flex h-12 items-stretch pt-5">
            <span className="w-6 rounded-control border bg-card" />
            <BesideGap length={`calc(var(--spacing) * ${step})`} />
            <span className="w-6 rounded-control border bg-card" />
          </div>
          <Code>gap-{step}</Code>
        </li>
      ))}
    </ul>
  );
}

function HeightColumn({ token, children }: { token: string; children: ReactNode }) {
  return (
    <div>
      <div className="flex flex-wrap items-end gap-2 px-2">{children}</div>
      <p className="mt-0 border-t border-foreground px-2 pt-1 text-xs tabular-nums">
        <Pixels length={`var(${token})`}>{(pixels) => `${pixels} px`}</Pixels>
      </p>
    </div>
  );
}

function ControlHeights() {
  const { t } = useLocale();
  return (
    <div inert className="flex flex-wrap items-end gap-y-6">
      <HeightColumn token="--control-height-inline">
        <Button size="xs" variant="outline">
          {t("designSystemSampleEdit")}
        </Button>
      </HeightColumn>
      <HeightColumn token="--control-height-default">
        <Button>{t("saveChanges")}</Button>
        <Input readOnly aria-label={t("name")} value="AquaSense" className="w-30" />
      </HeightColumn>
      <HeightColumn token="--control-height-prominent">
        <Button size="lg">{t("signIn")}</Button>
        <Input readOnly size="lg" aria-label={t("name")} value="Ada Lovelace" className="w-36" />
      </HeightColumn>
      <HeightColumn token="--control-height-textarea">
        <Textarea
          readOnly
          rows={1}
          aria-label={t("notesLabel")}
          value={t("notesLabel")}
          className="w-28 resize-none"
        />
      </HeightColumn>
    </div>
  );
}

function HitArea({ token, children }: { token: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="relative inline-flex items-center justify-center">
        <span
          className="absolute top-1/2 left-1/2 -translate-1/2 border border-dashed border-foreground bg-warning/40"
          style={{ width: `max(100%, var(${token}))`, height: `var(${token})` }}
        />
        <span className="relative inline-flex">{children}</span>
      </span>
      <span className="ml-2 text-xs tabular-nums">
        <Pixels length={`var(${token})`}>{(pixels) => `${pixels} × ${pixels} px`}</Pixels>
      </span>
    </div>
  );
}

function TargetSample({ token }: { token: string }) {
  const { t } = useLocale();
  if (token === "--target-min")
    return (
      <HitArea token={token}>
        <Checkbox checked aria-label={t("designSystemSampleCheckbox")} />
      </HitArea>
    );
  if (token === "--target-touch")
    return (
      <div className="py-3">
        <HitArea token={token}>
          <Switch checked aria-label={t("designSystemSampleSwitch")} />
        </HitArea>
      </div>
    );
  return (
    <div className="space-y-1">
      <div className="relative flex min-h-control items-center pl-(--shell-trigger-room)">
        <IconButton
          variant="ghost"
          label={t("designSystemBrowse")}
          className="absolute top-0 left-0"
        >
          <SidebarSimpleIcon aria-hidden="true" />
        </IconButton>
        <span className="type-page-title">{t("projects")}</span>
      </div>
      <span className="block w-fit">
        <StackedGapLabel length={`var(${token})`} />
      </span>
    </div>
  );
}

function StackedGapLabel({ length }: { length: string }) {
  return (
    <Pixels length={length}>
      {(pixels) => (
        <span className={cn("block py-0.5 text-center", GAP)} style={{ width: length }}>
          {pixels} px
        </span>
      )}
    </Pixels>
  );
}

const WINDOW = 1440;

function WindowScale({
  rows,
  place,
}: {
  rows: readonly TokenUse[];
  place: "start" | "center" | "end";
}) {
  const { t } = useLocale();
  return (
    <figure className="space-y-4">
      <div className="overflow-hidden rounded-surface border border-foreground/60 bg-background">
        <p className="border-b border-foreground/60 px-3 py-1 text-center text-xs tabular-nums">
          {t("designSystemWindow", { width: WINDOW })}
        </p>
        <ul className="space-y-3 py-3">
          {rows.map((row) => (
            <li
              key={row.token}
              className={cn(
                "flex flex-col gap-1",
                place === "end" && "items-end",
                place === "center" && "items-center",
              )}
            >
              <Pixels length={`var(${row.token})`}>
                {(pixels) => (
                  <Fragment>
                    <span className="px-3 text-xs">
                      <Code>{row.token}</Code>{" "}
                      <span className="whitespace-nowrap tabular-nums">{pixels} px</span>
                    </span>
                    <span
                      className={cn(
                        "flex h-12 flex-col gap-1.5 border bg-popover p-2",
                        place === "start" && "border-l-0",
                        place === "center" && "rounded-overlay shadow-overlay",
                        place === "end" && "rounded-l-overlay border-r-0 shadow-overlay",
                      )}
                      style={{ width: `${(pixels / WINDOW) * 100}%` }}
                    >
                      <span className="h-1.5 w-1/4 bg-foreground/60" />
                      <span className="h-1 w-full bg-foreground/20" />
                      <span className="h-1 w-3/4 bg-foreground/20" />
                    </span>
                  </Fragment>
                )}
              </Pixels>
            </li>
          ))}
        </ul>
      </div>
      <TokenKey rows={rows} />
    </figure>
  );
}

const isHeight = (row: TokenUse) => row.token.startsWith("--control-height");

export function SpacingPage() {
  return (
    <div className="space-y-8">
      <DocSection id="rhythm" title="designSystemSpaceRhythm">
        <TokenExamples>
          {RHYTHM.map((row) => (
            <TokenExample key={row.token} {...row}>
              <RhythmSample token={row.token} />
            </TokenExample>
          ))}
        </TokenExamples>
      </DocSection>
      <DocSection id="insets" title="designSystemSpaceInsets">
        <TokenExamples>
          {INSETS.map((row) => (
            <TokenExample key={row.token} {...row}>
              <InsetSample token={row.token} />
            </TokenExample>
          ))}
        </TokenExamples>
        <DoDont
          items={[
            {
              rule: "dsRuleInset",
              why: "dsRuleInsetWhy",
              do: { text: "dsRuleInsetDo", demo: <NestedSample /> },
              dont: { text: "dsRuleInsetDont", demo: <NestedSample swapped /> },
            },
          ]}
        />
      </DocSection>
      <DocSection id="scale" title="designSystemSpaceScale">
        <Note text="designSystemScaleNote" />
        <ScaleSample />
        <DoDont
          items={[
            {
              rule: "dsRuleAppSpacing",
              why: "dsRuleAppSpacingWhy",
              do: { text: "dsRuleAppSpacingDo" },
              dont: { text: "dsRuleAppSpacingDont" },
            },
            {
              rule: "dsRuleAppChevron",
              why: "dsRuleAppChevronWhy",
              do: { text: "dsRuleAppChevronDo" },
              dont: { text: "dsRuleAppChevronDont" },
            },
          ]}
        />
      </DocSection>
      <DocSection id="controls" title="designSystemSpaceControls">
        <div className="space-y-6 pt-2">
          <ControlHeights />
          <TokenKey rows={CONTROLS.filter(isHeight)} />
          <TokenExamples>
            {CONTROLS.filter((row) => !isHeight(row)).map((row) => (
              <TokenExample key={row.token} {...row}>
                <TargetSample token={row.token} />
              </TokenExample>
            ))}
          </TokenExamples>
        </div>
      </DocSection>
      <DocSection id="page-widths" title="designSystemWidthsPage">
        <WindowScale rows={PAGE_WIDTHS} place="start" />
      </DocSection>
      <DocSection id="editor-widths" title="designSystemWidthsEditor">
        <WindowScale rows={EDITOR_WIDTHS} place="end" />
      </DocSection>
      <DocSection id="modal-widths" title="designSystemWidthsModal">
        <WindowScale rows={MODAL_WIDTHS} place="center" />
      </DocSection>
    </div>
  );
}
