"use client";

import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { Switch } from "@/components/ui/switch";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { DocSection, DoDont } from "./doc-kit";
import { Note, TokenExamples, TokenValue } from "./foundation-kit";
import { HOW_TO_ANIMATE, WHEN_TO_ANIMATE } from "./motion-rules";
import { DrawnMenu, DrawnMenuItem } from "./overlay-samples";
import { SAMPLE_PEOPLE } from "./samples";

export const DURATIONS = [
  "--motion-instant",
  "--motion-fast",
  "--motion-base",
  "--motion-slow",
] as const;
export const EASINGS = ["--ease-out", "--ease-in", "--ease-move"] as const;
export const VENUE_MOTION = [
  "--tv-motion-enter",
  "--tv-motion-update",
  "--tv-motion-move",
  "--tv-ease-out",
  "--tv-ease-in-out",
] as const;

type Token = (typeof DURATIONS)[number] | (typeof EASINGS)[number] | (typeof VENUE_MOTION)[number];

const USES: Record<Token, MessageKey> = {
  "--motion-instant": "dsUseMotionInstant",
  "--motion-fast": "dsUseMotionFast",
  "--motion-base": "dsUseMotionBase",
  "--motion-slow": "dsUseMotionSlow",
  "--ease-out": "dsUseEaseOut",
  "--ease-in": "dsUseEaseIn",
  "--ease-move": "dsUseEaseMove",
  "--tv-motion-enter": "dsUseTvEnter",
  "--tv-motion-update": "dsUseTvUpdate",
  "--tv-motion-move": "dsUseTvMove",
  "--tv-ease-out": "dsUseEaseOut",
  "--tv-ease-in-out": "dsUseEaseMove",
};

const timing = (duration: string, easing: string) => ({
  transitionDuration: duration,
  transitionTimingFunction: `var(${easing})`,
});

interface SampleProps {
  on: boolean;
  duration: string;
  easing: string;
}

const MOVING = "motion-reduce:transition-none";

function RowSample({ on, ...time }: SampleProps) {
  return (
    <p
      className={cn(
        "w-48 rounded-control px-3 py-2 text-sm transition-colors",
        MOVING,
        on && "bg-accent",
      )}
      style={timing(time.duration, time.easing)}
    >
      {SAMPLE_PEOPLE[0].name}
    </p>
  );
}

function SwitchSample({ on }: SampleProps) {
  const { t } = useLocale();
  return <Switch checked={on} tabIndex={-1} aria-label={t("designSystemSampleSwitch")} />;
}

function MenuSample({ on, ...time }: SampleProps) {
  const { t } = useLocale();
  return (
    <div
      className={cn("w-40 transition", MOVING, !on && "-translate-y-2 opacity-0")}
      style={timing(time.duration, time.easing)}
    >
      <DrawnMenu>
        <DrawnMenuItem>{t("designSystemSampleEdit")}</DrawnMenuItem>
        <DrawnMenuItem>{t("duplicate")}</DrawnMenuItem>
      </DrawnMenu>
    </div>
  );
}

function PanelSample({ on, ...time }: SampleProps) {
  const { t } = useLocale();
  return (
    <div className="relative h-28 w-full max-w-64 overflow-hidden rounded-surface border bg-background">
      <div
        className={cn(
          "absolute inset-y-1 right-1 w-1/2 rounded-overlay border bg-popover p-2 text-sm transition-transform",
          MOVING,
          !on && "translate-x-[110%]",
        )}
        style={timing(time.duration, time.easing)}
      >
        {t("editProject")}
      </div>
    </div>
  );
}

function TileSample({ on, ...time }: SampleProps) {
  return (
    <div className="h-10 w-full max-w-64">
      <Surface
        padding="none"
        className={cn(
          "w-1/2 px-2 py-1.5 text-sm transition-transform",
          MOVING,
          on && "translate-x-full",
        )}
        style={timing(time.duration, time.easing)}
      >
        Open Campus
      </Surface>
    </div>
  );
}

const SAMPLES: Record<Token, (props: SampleProps) => ReactNode> = {
  "--motion-instant": RowSample,
  "--motion-fast": SwitchSample,
  "--motion-base": MenuSample,
  "--motion-slow": PanelSample,
  "--ease-out": PanelSample,
  "--ease-in": PanelSample,
  "--ease-move": TileSample,
  "--tv-motion-enter": MenuSample,
  "--tv-motion-update": RowSample,
  "--tv-motion-move": TileSample,
  "--tv-ease-out": PanelSample,
  "--tv-ease-in-out": TileSample,
};

function MotionExample({ token }: { token: Token }) {
  const { t } = useLocale();
  const Sample = SAMPLES[token];
  // What arrives or leaves rests on screen, so each play starts by putting it back.
  const rests = Sample === MenuSample || Sample === PanelSample;
  const leaves = token === "--ease-in";
  const [on, setOn] = useState(rests);
  const [rewinding, setRewinding] = useState(false);
  useEffect(() => {
    if (!rewinding) return;
    const timer = window.setTimeout(() => {
      setRewinding(false);
      setOn(!leaves);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [rewinding, leaves]);
  function play() {
    setOn(rests ? leaves : !on);
    setRewinding(rests);
  }
  const venue = token.startsWith("--tv");
  const isEasing = token.includes("ease");
  const duration = isEasing ? (venue ? "--tv-motion-move" : "--motion-slow") : token;
  const easing = isEasing ? token : venue ? "--tv-ease-out" : "--ease-out";
  return (
    <li className="grid gap-3 py-5 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] md:gap-8">
      <div className="min-w-0 space-y-1 text-sm">
        <p>{t(USES[token])}</p>
        <p className="font-mono type-meta">{token}</p>
        <TokenValue token={token} />
      </div>
      <div className="flex min-w-0 items-center gap-4">
        <Button variant="outline" onClick={play}>
          {t("designSystemPlay")} <span className="sr-only">{token}</span>
        </Button>
        <div inert className="min-w-0 flex-1">
          <Sample on={on} duration={rewinding ? "0s" : `var(${duration})`} easing={easing} />
        </div>
      </div>
    </li>
  );
}

const MOTION_GROUPS = [
  { id: "duration", title: "designSystemMotionDuration", tokens: DURATIONS },
  { id: "easing", title: "designSystemMotionEasing", tokens: EASINGS },
  { id: "venue-screens", title: "designSystemMotionVenue", tokens: VENUE_MOTION },
] as const;

export function MotionPage() {
  return (
    <div className="space-y-8">
      <Note text="designSystemReducedMotion" className="hidden motion-reduce:block" />
      <DocSection id="when" title="dsMotionWhen">
        <DoDont items={WHEN_TO_ANIMATE} />
      </DocSection>
      <DocSection id="how" title="dsMotionHow">
        <DoDont items={HOW_TO_ANIMATE} />
      </DocSection>
      {MOTION_GROUPS.map((group) => (
        <DocSection key={group.id} id={group.id} title={group.title}>
          <TokenExamples>
            {group.tokens.map((token) => (
              <MotionExample key={token} token={token} />
            ))}
          </TokenExamples>
        </DocSection>
      ))}
    </div>
  );
}
