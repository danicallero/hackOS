"use client";

import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import type { ReactNode } from "react";
import { CountChip } from "@/components/common/count-chip";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Surface } from "@/components/ui/surface";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Code, DocSection, DoDont, useComputedValue } from "./doc-kit";
import { Note, TokenExample, TokenExamples, TokenValue } from "./foundation-kit";
import { DrawnDialog, DrawnMenu, DrawnMenuItem } from "./overlay-samples";
import { SAMPLE_PEOPLE } from "./samples";

function MenuSample({ elevation }: { elevation?: "floating" | "modal" }) {
  const { t } = useLocale();
  return (
    <DrawnMenu elevation={elevation}>
      <DrawnMenuItem>{t("designSystemSampleEdit")}</DrawnMenuItem>
      <DrawnMenuItem>{t("duplicate")}</DrawnMenuItem>
    </DrawnMenu>
  );
}

function FieldSample() {
  const { t } = useLocale();
  return <Input readOnly aria-label={t("name")} value="Open Campus" className="w-40" />;
}

function SidebarSample({ className }: { className?: string }) {
  const { t } = useLocale();
  return (
    <div className={cn("w-40 rounded-frame border border-border bg-card p-2", className)}>
      {(["projects", "schedule", "rooms"] as const).map((key, index) => (
        <p
          key={key}
          className={cn("rounded-control px-2 py-1.5 text-sm", index === 0 && "bg-accent")}
        >
          {t(key)}
        </p>
      ))}
    </div>
  );
}

function BarsSample() {
  return (
    <div className="flex h-16 items-end gap-2">
      {[40, 100, 65, 80].map((share) => (
        <span key={share} className="w-6 rounded-mark bg-chart-1" style={{ height: `${share}%` }} />
      ))}
      <span className="ml-4 inline-flex size-4 items-center justify-center rounded-mark bg-primary text-primary-foreground">
        <CheckIcon aria-hidden="true" className="size-3" />
      </span>
    </div>
  );
}

function SaveButton() {
  const { t } = useLocale();
  return <Button>{t("saveChanges")}</Button>;
}

export const RADII = [
  ["--radius-control", "rounded-control", "dsUseRadiusControl"],
  ["--radius-surface", "rounded-surface", "dsUseRadiusSurface"],
  ["--radius-overlay", "rounded-overlay", "dsUseRadiusOverlay"],
  ["--radius-frame", "rounded-frame", "dsUseRadiusFrame"],
  ["--radius-button", "rounded-button", "dsUseRadiusButton"],
  ["--radius-mark", "rounded-mark", "dsUseRadiusMark"],
] as const satisfies readonly (readonly [string, string, MessageKey])[];

const RADIUS_SAMPLES: Record<(typeof RADII)[number][0], ReactNode> = {
  "--radius-control": <FieldSample />,
  "--radius-surface": (
    <Surface className="w-48">
      <p className="font-medium">Open Campus</p>
      <p className="type-meta">{SAMPLE_PEOPLE[0].name}</p>
    </Surface>
  ),
  "--radius-overlay": <MenuSample />,
  "--radius-frame": <SidebarSample />,
  "--radius-button": <SaveButton />,
  "--radius-mark": <BarsSample />,
};

export function RadiusPage() {
  return (
    <DocSection id="radius" title="designSystemRadiusTitle">
      <TokenExamples>
        {RADII.map(([token, utility, use]) => (
          <TokenExample
            key={token}
            token={token}
            utility={utility}
            use={use}
            value={<TokenValue token={token} />}
          >
            {RADIUS_SAMPLES[token]}
          </TokenExample>
        ))}
        <TokenExample token="rounded-full" utility="rounded-full" use="dsUseRadiusFull">
          <CountChip>18</CountChip>
          <Avatar>
            <AvatarFallback>AL</AvatarFallback>
          </Avatar>
        </TokenExample>
      </TokenExamples>
    </DocSection>
  );
}

export const SHADOWS = [
  ["--shadow-floating", "shadow-floating", "dsUseShadowFloating"],
  ["--shadow-overlay", "shadow-overlay", "dsUseShadowOverlay"],
] as const satisfies readonly (readonly [string, string, MessageKey])[];

function DialogSample() {
  const { t } = useLocale();
  return (
    <DrawnDialog
      title={t("designSystemSampleDeleteTitle")}
      description={t("designSystemSampleDeleteBody")}
      confirm={t("designSystemSampleDeleteConfirm")}
      destructive
    />
  );
}

export function ShadowPage() {
  return (
    <DocSection id="shadow" title="designSystemShadowTitle">
      <TokenExamples>
        {SHADOWS.map(([token, utility, use]) => (
          <TokenExample
            key={token}
            token={token}
            utility={utility}
            use={use}
            value={<TokenValue token={`--hackos-${utility}`} />}
          >
            <div className="flex w-full flex-wrap items-start gap-6 px-2 py-6">
              {utility === "shadow-overlay" ? (
                <DialogSample />
              ) : (
                <>
                  <div className="space-y-3">
                    <FieldSample />
                    <div>
                      <SaveButton />
                    </div>
                  </div>
                  <MenuSample />
                </>
              )}
            </div>
          </TokenExample>
        ))}
        <TokenExample token="border" utility="border" use="dsUseShadowNone">
          <div className="px-2">{RADIUS_SAMPLES["--radius-surface"]}</div>
        </TokenExample>
      </TokenExamples>
      <DoDont
        items={[
          {
            rule: "dsRuleShadowNotice",
            why: "dsRuleShadowNoticeWhy",
            do: { text: "dsRuleShadowNoticeDo", demo: <MenuSample /> },
            dont: { text: "dsRuleShadowNoticeDont", demo: <MenuSample elevation="modal" /> },
          },
        ]}
      />
    </DocSection>
  );
}

export const LAYERS = [
  ["z-raised", "z-raised", "dsUseZRaised"],
  ["z-sticky", "z-sticky", "dsUseZSticky"],
  ["z-pinned", "z-pinned", "dsUseZPinned"],
  ["z-nav", "z-nav", "dsUseZNav"],
  ["z-overlay", "z-overlay", "dsUseRadiusOverlay"],
  ["z-docked", "z-docked", "dsUseZDocked"],
  ["z-composer", "z-composer", "dsUseZComposer"],
  ["z-drag", "z-drag", "dsUseZDrag"],
  ["z-toast", "z-(--z-toast)", "dsUseZToast"],
] as const satisfies readonly (readonly [string, string, MessageKey])[];

function Layer({ index, utility, use }: { index: number; utility: string; use: MessageKey }) {
  const { t } = useLocale();
  const [ref, value] = useComputedValue("zIndex");
  return (
    <li
      ref={ref as React.Ref<never>}
      className={cn(
        "absolute h-24 rounded-surface border border-foreground/30 bg-card px-(--inset-compact) py-2",
        utility,
      )}
      style={{ top: `${index * 3}rem`, left: `${index * 3}%`, right: `${(8 - index) * 3}%` }}
    >
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate">{t(use)}</span>
        <span className="shrink-0 type-meta tabular-nums">
          <Code>{utility}</Code> {value}
        </span>
      </p>
    </li>
  );
}

export function ZIndexPage() {
  return (
    <DocSection id="z-index" title="designSystemZTitle">
      <Note text="designSystemLayerNote" />
      {/* Written from top to bottom, so only the z-index can put the last on top. */}
      <ul className="relative isolate h-[30rem] max-w-2xl">
        {LAYERS.map(([, utility, use], index) => (
          <Layer key={utility} index={index} utility={utility} use={use} />
        )).reverse()}
      </ul>
      <Note text="designSystemLocalLayers" />
    </DocSection>
  );
}

const WASHES = [
  ["5", "bg-foreground/5"],
  ["10", "bg-foreground/10"],
  ["20", "bg-foreground/20"],
  ["30", "bg-foreground/30"],
  ["40", "bg-foreground/40"],
] as const;

const SOLID = [
  ["50", "bg-foreground/50"],
  ["60", "bg-foreground/60"],
  ["70", "bg-foreground/70"],
  ["80", "bg-foreground/80"],
  ["90", "bg-foreground/90"],
] as const;

function Steps({ steps, text }: { steps: readonly (readonly [string, string])[]; text?: string }) {
  return (
    <ul className="w-full space-y-1">
      {steps.map(([step, utility]) => (
        <li key={step} className="flex items-center gap-3 text-sm">
          <span
            className={cn("flex h-9 min-w-0 flex-1 items-center rounded-control px-3", utility)}
          >
            {text}
          </span>
          <span className="w-10 text-right text-muted-foreground tabular-nums">{step}%</span>
        </li>
      ))}
    </ul>
  );
}

function DisabledSample() {
  const { t } = useLocale();
  return (
    <>
      <Button>{t("saveChanges")}</Button>
      <Button disabled>{t("saveChanges")}</Button>
    </>
  );
}

export function OpacityPage() {
  return (
    <DocSection id="opacity" title="designSystemOpacityTitle">
      <TokenExamples>
        <TokenExample token="/5 … /40" utility="bg-foreground/10" use="dsUseOpacityWash">
          <Steps steps={WASHES} text={SAMPLE_PEOPLE[0].name} />
        </TokenExample>
        <TokenExample token="/50 … /90" utility="bg-foreground/60" use="dsUseOpacitySolid">
          <Steps steps={SOLID} />
        </TokenExample>
        <TokenExample
          token="--button-disabled-opacity"
          utility="opacity-(--button-disabled-opacity)"
          use="dsUseOpacityDisabled"
          value={<TokenValue token="--button-disabled-opacity" />}
        >
          <DisabledSample />
        </TokenExample>
      </TokenExamples>
    </DocSection>
  );
}
