"use client";

import { BellIcon } from "@phosphor-icons/react/dist/csr/Bell";
import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { SegmentedControl } from "@/components/common/segmented-control";
import { ChangingNumber } from "@/components/projects/changing-number";
import { Button } from "@/components/ui/button";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Guideline } from "./doc-kit";
import { DrawnMenu, DrawnMenuItem } from "./overlay-samples";
import { SAMPLE_PEOPLE } from "./samples";

const enter = (duration: string, delay = "0ms"): CSSProperties => ({
  animationDuration: duration,
  animationDelay: delay,
  animationTimingFunction: "var(--ease-out)",
  animationFillMode: "backwards",
});

/** At rest until it is played: `round` counts the plays and restarts the sample as its key. */
function Played({
  action = "designSystemPlay",
  children,
}: {
  action?: MessageKey;
  children: (round: number) => ReactNode;
}) {
  const { t } = useLocale();
  const [round, setRound] = useState(0);
  return (
    <div className="flex w-full min-w-0 items-start gap-4">
      <Button variant="outline" onClick={() => setRound((current) => current + 1)}>
        {t(action)}
      </Button>
      <div inert className="min-w-0 flex-1 overflow-hidden">
        {children(round)}
      </div>
    </div>
  );
}

function MenuEntrance({ from, duration }: { from: string; duration: string }) {
  const { t } = useLocale();
  return (
    <Played action="more">
      {(round) => (
        <div
          key={round}
          className={cn("w-40", round > 0 && ["animate-in fade-in-0", from])}
          style={enter(duration)}
        >
          <DrawnMenu>
            <DrawnMenuItem>{t("designSystemSampleEdit")}</DrawnMenuItem>
            <DrawnMenuItem>{t("duplicate")}</DrawnMenuItem>
          </DrawnMenu>
        </div>
      )}
    </Played>
  );
}

function RestlessIcon() {
  return (
    <Played>
      {(round) => (
        <BellIcon
          key={round}
          aria-hidden="true"
          className={cn("size-6", round > 0 && "animate-pulse")}
          style={{ animationIterationCount: 3 }}
        />
      )}
    </Played>
  );
}

const PEOPLE = SAMPLE_PEOPLE.slice(0, 3);

type RowsEntrance = "none" | "together" | "staggered";

function RowsSample({ entrance }: { entrance: RowsEntrance }) {
  return (
    <Played>
      {(round) => {
        const list = entrance === "together" && round > 0;
        const rows = entrance === "staggered" && round > 0;
        return (
          <ul
            key={round}
            className={cn(
              "divide-y text-sm",
              list && "animate-in fade-in-0 slide-in-from-bottom-1",
            )}
            style={enter("var(--motion-base)")}
          >
            {PEOPLE.map((person, index) => (
              <li
                key={person.id}
                className={cn("py-2", rows && "animate-in fade-in-0 slide-in-from-bottom-4")}
                style={enter("400ms", `${index * 200}ms`)}
              >
                {person.name}
              </li>
            ))}
          </ul>
        );
      }}
    </Played>
  );
}

const PLACES = [3, 2, 1];

function PlaceSample() {
  const { t } = useLocale();
  return (
    <Played>
      {(round) => (
        <p className="w-16 text-center">
          <ChangingNumber value={PLACES[round % PLACES.length]} className="type-figure block" />{" "}
          <span className="type-meta">{t("queuePositionLabel")}</span>
        </p>
      )}
    </Played>
  );
}

const TICKS = 5;
const CLOCK_START = 42;

function Ticking() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (tick === TICKS) return;
    const timer = window.setTimeout(() => setTick(tick + 1), 1000);
    return () => window.clearTimeout(timer);
  }, [tick]);
  return <ChangingNumber value={CLOCK_START - tick} className="inline-block" />;
}

function ClockSample() {
  return (
    <Played>
      {(round) => (
        <p className="type-figure tabular-nums">
          12:{round > 0 ? <Ticking key={round} /> : CLOCK_START}
        </p>
      )}
    </Played>
  );
}

const VIEWS = ["scheduleList", "scheduleCalendar"] as const;

function ChoiceSample() {
  const { t } = useLocale();
  const [view, setView] = useState<(typeof VIEWS)[number]>("scheduleList");
  return (
    <SegmentedControl
      label={t("viewMenuLabel")}
      value={view}
      onValueChange={setView}
      items={VIEWS.map((value) => ({ value, label: t(value) }))}
    />
  );
}

function SavingSample() {
  const { t } = useLocale();
  return <Button loading>{t("saveChanges")}</Button>;
}

function BeatingDot() {
  const { t } = useLocale();
  return (
    <Played>
      {(round) => (
        <p key={round} className="flex items-center gap-2 text-sm">
          <span
            aria-hidden="true"
            className={cn("size-2 rounded-full bg-success", round > 0 && "animate-pulse")}
            style={{ animationIterationCount: 3 }}
          />
          {t("designSystemSampleOnline")}
        </p>
      )}
    </Played>
  );
}

function HoverSample({ lifts = false }: { lifts?: boolean }) {
  return (
    <div
      className={cn(
        "group flex w-full max-w-60 items-center justify-between rounded-surface border bg-card p-(--inset-compact) text-sm transition hover:bg-row-hover",
        lifts && "hover:-translate-y-2 hover:shadow-overlay",
      )}
    >
      Open Campus
      <CaretRightIcon
        aria-hidden="true"
        className={cn("size-4 transition-transform", !lifts && "group-hover:translate-x-0.5")}
      />
    </div>
  );
}

export const WHEN_TO_ANIMATE: readonly Guideline[] = [
  {
    rule: "dsMotionPurpose",
    why: "dsMotionPurposeWhy",
    do: {
      text: "dsMotionPurposeDo",
      demo: <MenuEntrance from="slide-in-from-top-1" duration="var(--motion-base)" />,
    },
    dont: { text: "dsMotionPurposeDont", demo: <RestlessIcon /> },
  },
  {
    rule: "dsMotionOften",
    why: "dsMotionOftenWhy",
    do: { text: "dsMotionOftenDo", demo: <RowsSample entrance="none" /> },
    dont: { text: "dsMotionOftenDont", demo: <RowsSample entrance="staggered" /> },
  },
  {
    rule: "dsMotionNumber",
    why: "dsMotionNumberWhy",
    do: { text: "dsMotionNumberDo", demo: <PlaceSample /> },
    dont: { text: "dsMotionNumberDont", demo: <ClockSample /> },
  },
  {
    rule: "dsMotionChoice",
    why: "dsMotionChoiceWhy",
    do: { text: "dsMotionChoiceDo", demo: <ChoiceSample /> },
    dont: { text: "dsMotionChoiceDont" },
  },
  {
    rule: "dsMotionRefusal",
    why: "dsMotionRefusalWhy",
    do: { text: "dsMotionRefusalDo" },
    dont: { text: "dsMotionRefusalDont" },
  },
  {
    rule: "dsMotionLoop",
    why: "dsMotionLoopWhy",
    do: { text: "dsMotionLoopDo", demo: <SavingSample /> },
    dont: { text: "dsMotionLoopDont", demo: <BeatingDot /> },
  },
];

export const HOW_TO_ANIMATE: readonly Guideline[] = [
  {
    rule: "dsMotionShort",
    why: "dsMotionShortWhy",
    do: {
      text: "dsMotionShortDo",
      demo: <MenuEntrance from="slide-in-from-top-1" duration="var(--motion-base)" />,
    },
    dont: {
      text: "dsMotionShortDont",
      demo: <MenuEntrance from="slide-in-from-top-1" duration="900ms" />,
    },
  },
  {
    rule: "dsMotionOrigin",
    why: "dsMotionOriginWhy",
    do: {
      text: "dsMotionOriginDo",
      demo: <MenuEntrance from="slide-in-from-top-1" duration="var(--motion-base)" />,
    },
    dont: {
      text: "dsMotionOriginDont",
      demo: <MenuEntrance from="slide-in-from-right-full" duration="var(--motion-slow)" />,
    },
  },
  {
    rule: "dsMotionTogether",
    why: "dsMotionTogetherWhy",
    do: { text: "dsMotionTogetherDo", demo: <RowsSample entrance="together" /> },
    dont: { text: "dsMotionTogetherDont", demo: <RowsSample entrance="staggered" /> },
  },
  {
    rule: "dsMotionHover",
    why: "dsMotionHoverWhy",
    do: { text: "dsMotionHoverDo", demo: <HoverSample /> },
    dont: { text: "dsMotionHoverDont", demo: <HoverSample lifts /> },
  },
  {
    rule: "dsMotionSmooth",
    why: "dsMotionSmoothWhy",
    do: { text: "dsMotionSmoothDo" },
    dont: { text: "dsMotionSmoothDont" },
  },
  {
    rule: "dsMotionReduced",
    why: "dsMotionReducedWhy",
    do: { text: "dsMotionReducedDo" },
    dont: { text: "dsMotionReducedDont" },
  },
];
