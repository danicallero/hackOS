"use client";

import type { Icon } from "@phosphor-icons/react";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { EventLockup } from "@/components/common/brand";
import { PageTitle } from "@/components/common/page-title";
import { PlainButton } from "@/components/common/plain-button";
import {
  type DockAction,
  DockRow,
  JourneyDockContext,
  type JourneyDockHost,
} from "@/components/journey/journey-dock";
import { Spinner } from "@/components/ui/spinner";
import { HoverHint } from "@/components/ui/tooltip";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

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
  status?: string;
  /** Answered (done, skipped or declined): what the bar fills. Put off is still open. */
  done: boolean;
}

interface PageText {
  title: string;
  lead?: string;
  /** Which question of the step this is, for a step that asks several. */
  question?: string;
  /** Still loading: focus moves to the title once it is the page's own. */
  waiting?: boolean;
}

const JourneyPageContext = createContext<((page: PageText | null) => void) | null>(null);

/** H55, H61: a step that asks one thing per page gives each page's own title, in place of the step's. */
export function JourneyPage({
  title,
  lead,
  question,
  waiting,
  children,
}: PageText & { children: React.ReactNode }) {
  const setPage = useContext(JourneyPageContext);
  useLayoutEffect(() => {
    setPage?.({ title, lead, question, waiting });
    return () => setPage?.(null);
  }, [setPage, title, lead, question, waiting]);
  return children;
}

/** Back belongs to the stage, so a step that is loading or failed can always be left. */
export function JourneyStage<Id extends string>({
  screen,
  order,
  wash,
  symbol: StepSymbol,
  title: stepTitle,
  lead: stepLead,
  segments = [],
  current,
  onOpen,
  onBack,
  exits,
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
  exits?: readonly DockAction[];
  pending?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const positionId = useId();
  const questionId = useId();
  const [page, setPage] = useState<PageText | null>(null);
  const { title, lead, question } = page ?? {
    title: stepTitle,
    lead: stepLead,
    question: undefined,
  };
  const position = segments.findIndex((item) => item.id === current);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [taken, setTaken] = useState(false);
  const dock = useMemo<JourneyDockHost>(
    () => ({ slot, setTaken, onBack, exits, pending }),
    [slot, onBack, exits, pending],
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
  const waiting = page?.waiting ?? false;
  useEffect(() => {
    if (focused.current === screen || waiting) return;
    focused.current = screen;
    stage.current?.scrollIntoView?.({ block: "start" });
    heading.current?.focus({ preventScroll: true });
  }, [screen, waiting]);

  return (
    <div ref={stage} className="journey" data-wash={wash}>
      <PageTitle title={title} />
      <div aria-hidden="true" className="journey-backdrop">
        <StepSymbol key={wash} weight="fill" className="journey-symbol" />
      </div>
      <div className="journey-body">
        <header className="journey-header space-y-(--space-within-section)">
          <EventLockup className="h-6 lg:mb-8 lg:h-7" />
          <h1
            ref={heading}
            tabIndex={-1}
            aria-describedby={
              [position >= 0 && positionId, question && questionId].filter(Boolean).join(" ") ||
              undefined
            }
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
          {question && (
            <p id={questionId} className="type-meta">
              {question}
            </p>
          )}
          {lead && (
            <div className="text-muted-foreground max-w-prose text-base text-pretty">{lead}</div>
          )}
        </header>
        <div className="journey-main">
          <JourneyDockContext.Provider value={dock}>
            <JourneyPageContext.Provider value={setPage}>
              <div
                key={screen}
                data-direction={shown.direction}
                className="journey-content journey-enter"
              >
                {children}
              </div>
            </JourneyPageContext.Provider>
          </JourneyDockContext.Provider>
          <div className="journey-dock">
            <div ref={setSlot} />
            {!taken && <DockRow onBack={onBack} exits={exits} pending={pending} />}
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
      <ol className="flex gap-(--space-related)">
        {segments.map((item, index) => (
          <li key={item.id} className="min-w-0 flex-1">
            <HoverHint text={item.label}>
              <PlainButton
                type="button"
                aria-label={item.status ? `${item.label}, ${item.status}` : item.label}
                aria-current={index === position ? "step" : undefined}
                onClick={() => onOpen?.(item.id)}
                className="journey-segment button-interaction flex h-(--target-min) w-full items-center rounded-control pointer-coarse:h-(--target-touch)"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "block w-full rounded-full",
                    index === position ? "h-2" : "h-1",
                    item.done ? "journey-hue-fill" : "journey-track",
                  )}
                />
              </PlainButton>
            </HoverHint>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The stage before the journey is known: its tint alone, so nothing flashes or moves. */
export function JourneyLoading() {
  const { t } = useLocale();
  return (
    <div className="journey" data-wash="talk">
      <div aria-hidden="true" className="journey-backdrop" />
      <div className="m-auto">
        <Spinner className="size-6" label={t("loading")} />
      </div>
    </div>
  );
}

export function JourneyCard({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("journey-card", className)} {...props} />;
}

export function JourneyPoints({
  points,
}: {
  points: readonly { id: string; icon: Icon; title: string; body?: string }[];
}) {
  return (
    <JourneyCard>
      <ul className="space-y-(--space-within-section)">
        {points.map(({ id, icon: PointIcon, title, body }) => (
          <li key={id} className="flex gap-4">
            <PointIcon aria-hidden="true" className="journey-hue mt-0.5 size-6 shrink-0" />
            <div className="min-w-0">
              <p className="type-section-title">{title}</p>
              {body && <p className="text-muted-foreground text-pretty">{body}</p>}
            </div>
          </li>
        ))}
      </ul>
    </JourneyCard>
  );
}
