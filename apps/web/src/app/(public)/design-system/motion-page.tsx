"use client";

import { type ComponentType, useEffect, useState } from "react";
import { SegmentedControl } from "@/components/common/segmented-control";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { motionMs } from "@/lib/motion";
import { TvMark } from "../tv/tv-mark";
import { TvVisitor } from "../tv/tv-visitor";
import { DocSection } from "./doc-kit";
import { Note, TokenExamples, TokenValue } from "./foundation-kit";
import { CurveExamples } from "./motion-curves";
import {
  ArrivalTry,
  ChoiceTry,
  DialogTry,
  FoldTry,
  GapTry,
  HintTry,
  MenuTry,
  PanelTry,
  PositionTry,
  PressTry,
  QueueTry,
  RefusalTry,
  SortTry,
  StarTry,
  SwitchTry,
  WaitTry,
} from "./motion-tries";

export const DURATIONS = [
  "--motion-instant",
  "--motion-fast",
  "--motion-base",
  "--motion-slow",
  "--motion-travel",
  "--motion-mark",
] as const;
export const EASINGS = ["--ease-fade", "--ease-move"] as const;
export const VENUE_MOTION = [
  "--tv-motion-enter",
  "--tv-motion-update",
  "--tv-motion-move",
  "--tv-motion-mark",
  "--tv-ease-out",
  "--tv-ease-in-out",
] as const;

type Duration = (typeof DURATIONS)[number];
type Token = Duration | (typeof EASINGS)[number] | (typeof VENUE_MOTION)[number];

const USES: Record<Token, MessageKey> = {
  "--motion-instant": "dsUseMotionInstant",
  "--motion-fast": "dsUseMotionFast",
  "--motion-base": "dsUseMotionBase",
  "--motion-slow": "dsUseMotionSlow",
  "--motion-travel": "dsUseMotionTravel",
  "--motion-mark": "dsUseMotionMark",
  "--ease-fade": "dsUseEaseFade",
  "--ease-move": "dsUseEaseMove",
  "--tv-motion-enter": "dsUseTvEnter",
  "--tv-motion-update": "dsUseTvUpdate",
  "--tv-motion-move": "dsUseTvMove",
  "--tv-motion-mark": "dsUseTvMark",
  "--tv-ease-out": "dsUseEaseFade",
  "--tv-ease-in-out": "dsUseEaseMove",
};

interface MotionEvent {
  title: MessageKey;
  note: MessageKey;
  /** None for what is there at once, and for a loop, which lasts as long as the wait. */
  enter?: Duration;
  /** Only when it leaves in another time. */
  exit?: Duration;
  Try: ComponentType;
}

const APPEARS: readonly MotionEvent[] = [
  {
    title: "dsMotionMenu",
    note: "dsMotionMenuNote",
    exit: "--motion-base",
    Try: MenuTry,
  },
  {
    title: "dsMotionHint",
    note: "dsMotionHintNote",
    exit: "--motion-base",
    Try: HintTry,
  },
  {
    title: "dsMotionDialog",
    note: "dsMotionDialogNote",
    enter: "--motion-slow",
    exit: "--motion-fast",
    Try: DialogTry,
  },
  {
    title: "dsMotionPanel",
    note: "dsMotionPanelNote",
    enter: "--motion-travel",
    exit: "--motion-slow",
    Try: PanelTry,
  },
  {
    title: "dsMotionFold",
    note: "dsMotionFoldNote",
    enter: "--motion-base",
    Try: FoldTry,
  },
];

const MOVES: readonly MotionEvent[] = [
  {
    title: "dsMotionChoice",
    note: "dsMotionChoiceNote",
    enter: "--motion-base",
    Try: ChoiceTry,
  },
  {
    title: "dsMotionQueue",
    note: "dsMotionQueueNote",
    enter: "--motion-travel",
    Try: QueueTry,
  },
  {
    title: "dsMotionArrival",
    note: "dsMotionArrivalNote",
    enter: "--motion-slow",
    Try: ArrivalTry,
  },
  {
    title: "dsMotionGap",
    note: "dsMotionGapNote",
    enter: "--motion-base",
    Try: GapTry,
  },
  {
    title: "dsMotionSort",
    note: "dsMotionSortNote",
    enter: "--motion-base",
    Try: SortTry,
  },
];

const ANSWERS: readonly MotionEvent[] = [
  {
    title: "dsMotionPosition",
    note: "dsMotionPositionNote",
    enter: "--motion-slow",
    Try: PositionTry,
  },
  {
    title: "dsMotionRefusal",
    note: "dsMotionRefusalNote",
    enter: "--motion-travel",
    Try: RefusalTry,
  },
  {
    title: "dsMotionPress",
    note: "dsMotionPressNote",
    enter: "--motion-instant",
    Try: PressTry,
  },
  {
    title: "dsMotionSwitch",
    note: "dsMotionSwitchNote",
    enter: "--motion-fast",
    Try: SwitchTry,
  },
  {
    title: "dsMotionStar",
    note: "dsMotionStarNote",
    enter: "--motion-slow",
    Try: StarTry,
  },
  {
    title: "dsMotionWait",
    note: "dsMotionWaitNote",
    Try: WaitTry,
  },
];

const EVENTS = [
  { title: "dsMotionAppears", events: APPEARS },
  { title: "dsMotionMoves", events: MOVES },
  { title: "dsMotionAnswers", events: ANSWERS },
] as const satisfies readonly { title: MessageKey; events: readonly MotionEvent[] }[];

const STILL = [
  "dsMotionStill1",
  "dsMotionStill2",
  "dsMotionStill3",
  "dsMotionStill4",
  "dsMotionStill5",
  "dsMotionStill6",
] as const satisfies readonly MessageKey[];

const ADDING = [
  "dsMotionAdd1",
  "dsMotionAdd2",
  "dsMotionAdd3",
  "dsMotionAdd4",
  "dsMotionAdd5",
] as const satisfies readonly MessageKey[];

/** What already moves by itself, so nobody writes it again. */
const PIECES: readonly (readonly [piece: string, use: MessageKey])[] = [
  ["Modal, Sheet, DropdownMenu, Popover, HoverHint", "dsMotionUseOverlay"],
  ["Disclosure, Fold", "dsMotionUseFold"],
  ["RowList", "dsMotionUseList"],
  ["useTravel", "dsMotionUseTravel"],
  ["useArrival", "dsMotionUseArrival"],
  ["sortTransition", "dsMotionUseSort"],
  ["useSlidingMark", "dsMotionUseMark"],
  ["transition-colors, transition-opacity", "dsMotionUseColour"],
  ["animate()", "dsMotionUseAnimate"],
];

const SPEEDS = { real: 1, slowed: 6 } as const;
type Speed = keyof typeof SPEEDS;

/** Slows the real tokens, so the menus and panels that open outside this page slow down too. */
function useSpeed(speed: Speed) {
  useEffect(() => {
    if (speed === "real") return;
    const { style } = document.documentElement;
    const slowed = DURATIONS.map((token) => [token, motionMs(token) * SPEEDS[speed]] as const);
    for (const [token, ms] of slowed) style.setProperty(token, `${ms}ms`);
    return () => {
      for (const token of DURATIONS) style.removeProperty(token);
    };
  }, [speed]);
}

function EventTime({ message, token }: { message: MessageKey; token: Duration }) {
  const { t } = useLocale();
  const [before, after] = t(message, { time: "|" }).split("|");
  return (
    <span className="whitespace-nowrap">
      {before}
      <TokenValue token={token} />
      {after}
    </span>
  );
}

function EventRow({ title, note, enter, exit, Try }: MotionEvent) {
  const { t } = useLocale();
  return (
    <li className="grid gap-4 py-6 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] md:gap-10">
      <div className="min-w-0 space-y-1 text-sm">
        <h4 className="font-medium">{t(title)}</h4>
        <p className="text-pretty">{t(note)}</p>
        <p className="flex flex-wrap gap-x-3 type-meta tabular-nums">
          {enter &&
            (exit ? (
              <EventTime message="dsMotionIn" token={enter} />
            ) : (
              <TokenValue token={enter} />
            ))}
          {exit && <EventTime message="dsMotionOut" token={exit} />}
        </p>
      </div>
      <div className="min-w-0 self-center">
        <Try />
      </div>
    </li>
  );
}

function Lines({ items }: { items: readonly MessageKey[] }) {
  const { t } = useLocale();
  return (
    <ul className="max-w-prose space-y-2 text-sm">
      {items.map((item) => (
        <li key={item} className="text-pretty">
          {t(item)}
        </li>
      ))}
    </ul>
  );
}

function Pieces() {
  const { t } = useLocale();
  return (
    <ul className="divide-y divide-border text-sm">
      {PIECES.map(([piece, use]) => (
        <li
          key={piece}
          className="grid gap-x-6 gap-y-1 py-2 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]"
        >
          <code className="font-mono type-meta">{piece}</code>
          <span className="text-pretty">{t(use)}</span>
        </li>
      ))}
    </ul>
  );
}

function TokenRows({ tokens }: { tokens: readonly Token[] }) {
  const { t } = useLocale();
  return (
    <ul className="divide-y divide-border text-sm">
      {tokens.map((token) => (
        <li
          key={token}
          className="grid gap-x-6 gap-y-1 py-2 sm:grid-cols-[10rem_12rem_minmax(0,1fr)]"
        >
          <code className="font-mono type-meta">{token}</code>
          <TokenValue token={token} />
          <span>{t(USES[token])}</span>
        </li>
      ))}
    </ul>
  );
}

export function MotionPage() {
  const { t } = useLocale();
  const [speed, setSpeed] = useState<Speed>("real");
  useSpeed(speed);
  return (
    <div className="space-y-8">
      <Note text="designSystemReducedMotion" className="hidden motion-reduce:block" />
      <DocSection id="events" title="dsMotionEvents">
        <SegmentedControl
          label={t("dsMotionSpeed")}
          value={speed}
          onValueChange={setSpeed}
          items={[
            { value: "real", label: t("dsMotionReal") },
            { value: "slowed", label: t("dsMotionSlowed") },
          ]}
        />
        {EVENTS.map(({ title, events }) => (
          <div key={title}>
            <h3 className="type-subheading">{t(title)}</h3>
            <TokenExamples>
              {events.map((event) => (
                <EventRow key={event.title} {...event} />
              ))}
            </TokenExamples>
          </div>
        ))}
      </DocSection>
      <DocSection id="still" title="dsMotionStill">
        <Lines items={STILL} />
      </DocSection>
      <DocSection id="adding" title="dsMotionAdd">
        <Pieces />
        <Lines items={ADDING} />
      </DocSection>
      <DocSection id="tokens" title="dsMotionTokens">
        <CurveExamples />
        <TokenRows tokens={DURATIONS} />
      </DocSection>
      <DocSection id="venue-screens" title="designSystemMotionVenue">
        <TokenRows tokens={VENUE_MOTION} />
        <Lines items={["dsMotionVenueIdle"]} />
        <div className="flex h-24 items-center gap-4 rounded-md bg-(--brand-ink) px-6 text-(--brand-cream)">
          <TvMark />
          <TvVisitor />
        </div>
      </DocSection>
    </div>
  );
}
