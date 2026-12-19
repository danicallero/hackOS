"use client";

import type { Icon } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { EventLockup } from "@/components/common/brand";
import { PageTitle } from "@/components/common/page-title";
import { Spinner } from "@/components/common/spinner";
import {
  DockRow,
  JourneyDockContext,
  type JourneyDockHost,
} from "@/components/onboarding/journey/journey-dock";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The schedule category whose colour a step wears. */
export type JourneyWash =
  | "activity"
  | "meal"
  | "workshop"
  | "games"
  | "talk"
  | "ceremony"
  | "deadline";

export interface JourneySegment<Id extends string = string> {
  id: Id;
  label: string;
  /** What the person already answered, e.g. "done"; read after the label. */
  status?: string;
  done: boolean;
}

/**
 * The full-screen frame every onboarding screen shares: tint, symbol, title,
 * progress, content and the dock. Changing `screen` plays the transition and
 * moves focus to the new title; `order` decides which way it slides. Back and
 * "Finish later" belong to the stage, so a step that is still loading or failed
 * to load can always be left: "Finish later" sits in the header, once, beside
 * the event's lockup, and the dock keeps only Back and the way forward.
 */
export function JourneyStage<Id extends string>({
  screen,
  order,
  wash,
  symbol: StepSymbol,
  title,
  lead,
  segments = [],
  current,
  onOpen,
  onBack,
  onLeave,
  pending = false,
  children,
}: {
  screen: string;
  order: number;
  wash: JourneyWash;
  symbol: Icon;
  title: string;
  lead?: React.ReactNode;
  segments?: readonly JourneySegment<Id>[];
  current?: Id;
  onOpen?: (id: Id) => void;
  onBack?: () => void;
  /** Leaves the journey to pick it up again later; absent where finishing is the way out. */
  onLeave?: () => void;
  pending?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const positionId = useId();
  const position = segments.findIndex((item) => item.id === current);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [taken, setTaken] = useState(false);
  const dock = useMemo<JourneyDockHost>(
    () => ({ slot, setTaken, onBack, pending }),
    [slot, onBack, pending],
  );
  const [shown, setShown] = useState<{
    screen: string;
    order: number;
    direction?: "forward" | "back";
  }>({ screen, order });
  if (shown.screen !== screen)
    setShown({ screen, order, direction: order < shown.order ? "back" : "forward" });

  const stage = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef(screen);
  useEffect(() => {
    if (focused.current === screen) return;
    focused.current = screen;
    stage.current?.scrollIntoView?.({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [screen]);

  return (
    <div ref={stage} className="journey" data-wash={wash}>
      <PageTitle title={title} />
      <div aria-hidden="true" className="journey-backdrop">
        <StepSymbol key={wash} weight="fill" className="journey-symbol" />
      </div>
      <div className="journey-body">
        <header className="journey-header space-y-5">
          <div className="flex min-h-(--target-min) items-center lg:mb-8 justify-between gap-4 pointer-coarse:min-h-(--target-touch)">
            <EventLockup className="h-6 lg:h-7" />
            {onLeave && (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={onLeave}
                className="-mr-3 shrink-0 pointer-coarse:h-(--target-touch)"
              >
                {t("onboardingFinishLater")}
              </Button>
            )}
          </div>
          <h1
            ref={heading}
            tabIndex={-1}
            aria-describedby={position >= 0 ? positionId : undefined}
            className="journey-title"
          >
            {title}
          </h1>
          {position >= 0 && (
            <p id={positionId} className="sr-only">
              {t("onboardingStepOf", { n: position + 1, total: segments.length })}
            </p>
          )}
          {segments.length > 1 && (
            <JourneyProgress segments={segments} current={current} onOpen={onOpen} />
          )}
          {lead && (
            <div className="text-muted-foreground max-w-prose text-base text-pretty">{lead}</div>
          )}
        </header>
        <div className="journey-main">
          <JourneyDockContext.Provider value={dock}>
            <div
              key={screen}
              data-direction={shown.direction}
              className="journey-content journey-enter"
            >
              {children}
            </div>
          </JourneyDockContext.Provider>
          <div className="journey-dock">
            <div ref={setSlot} />
            {!taken && <DockRow onBack={onBack} pending={pending} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function JourneyProgress<Id extends string>({
  segments,
  current,
  onOpen,
}: {
  segments: readonly JourneySegment<Id>[];
  current?: Id;
  onOpen?: (id: Id) => void;
}) {
  const { t } = useLocale();
  const position = segments.findIndex((item) => item.id === current);
  return (
    <nav aria-label={t("onboardingProgress")}>
      <ol className="flex gap-1.5">
        {segments.map((item, index) => (
          <li key={item.id} className="min-w-0 flex-1">
            <button
              type="button"
              title={item.label}
              aria-label={item.status ? `${item.label}, ${item.status}` : item.label}
              aria-current={index === position ? "step" : undefined}
              onClick={() => onOpen?.(item.id)}
              className="journey-segment button-interaction flex h-(--target-min) w-full items-center rounded-sm pointer-coarse:h-(--target-touch)"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "block w-full rounded-full",
                  index === position ? "h-2" : "h-1",
                  item.done || index <= position ? "journey-hue-fill" : "journey-track",
                )}
              />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The stage before the journey is known: its tint alone, so nothing flashes or moves. */
export function JourneyLoading() {
  return (
    <div className="journey" data-wash="talk">
      <div aria-hidden="true" className="journey-backdrop" />
      <Spinner className="m-auto size-6" />
    </div>
  );
}

/** Moves focus to a part's heading when a step changes part without changing screen. */
export function usePartHeading(part: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(part);
  useEffect(() => {
    if (shown.current === part) return;
    shown.current = part;
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: "center" });
  }, [part]);
  return heading;
}

/** One card on the tinted canvas. */
export function JourneyCard({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("journey-card", className)} {...props} />;
}

/** Icon, title and purpose in one card: the intro's steps and each step's reasons. */
export function JourneyPoints({
  points,
}: {
  points: readonly { id: string; icon: Icon; title: string; body?: string }[];
}) {
  return (
    <JourneyCard>
      <ul className="space-y-5">
        {points.map(({ id, icon: PointIcon, title, body }) => (
          <li key={id} className="flex gap-4">
            <PointIcon aria-hidden="true" className="journey-hue mt-0.5 size-6 shrink-0" />
            <div className="min-w-0">
              <p className="text-base font-semibold">{title}</p>
              {body && <p className="text-muted-foreground text-pretty">{body}</p>}
            </div>
          </li>
        ))}
      </ul>
    </JourneyCard>
  );
}
