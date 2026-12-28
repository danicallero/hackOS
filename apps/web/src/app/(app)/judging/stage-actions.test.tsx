import { fireEvent, getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { QueueEntry } from "@/lib/queue";
import { setupReactRoot } from "@/test/react-root";
import { queueEntry } from "@/test/room-view";
import { judgingAnchorSelector } from "./judging-anchors";
import { type StageActionProps, StageActions, TimerButton } from "./stage-actions";
import { BigTeamClock } from "./team-clock";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t }) }));

const dom = setupReactRoot();
afterEach(() => vi.useRealTimers());

const next = queueEntry(8, "called");
const team = (status: string, patch: Partial<QueueEntry> = {}) => queueEntry(7, status, patch);

function render(props: Partial<StageActionProps>) {
  const onStageAction = vi.fn();
  const onCall = vi.fn();
  const all: StageActionProps = {
    active: null,
    next: null,
    waiting: null,
    canJudge: true,
    busy: null,
    onStageAction,
    onCall,
    ...props,
  };
  act(() =>
    dom.root.render(
      <>
        <TimerButton {...all} />
        <StageActions {...all} />
      </>,
    ),
  );
  return { onStageAction, onCall };
}
const button = (name: string) => queryByRole(dom.container, "button", { name });
const press = (name: string) =>
  act(() => fireEvent.click(getByRole(dom.container, "button", { name })));

// H32, H33, H36
it.each([
  [null, next, "judgingBringInTeam", [next, "bring-in", "teamBroughtInShort"]],
  [team("in_room"), next, "startPresentation", [team("in_room"), "start", "presentationStarted"]],
  [
    team("presenting"),
    next,
    "endPresentation",
    [team("presenting"), "complete", "presentationEnded"],
  ],
])("offers the step that comes now: %#", (active, atDoor, name, sent) => {
  const { onStageAction } = render({ active, next: atDoor });
  press(name);
  expect(onStageAction).toHaveBeenCalledExactlyOnceWith(...sent);
});

it("calls the first of the queue when nobody is at the door", () => {
  const { onCall } = render({ waiting: queueEntry(9, "waiting") });
  press("judgingCallTeam");
  expect(onCall).toHaveBeenCalledExactlyOnceWith(queueEntry(9, "waiting"));
});

it("ends a presentation without anyone at the door", () => {
  const { onStageAction } = render({ active: team("presenting") });
  press("endPresentation");
  expect(onStageAction).toHaveBeenCalledWith(team("presenting"), "complete", "presentationEnded");
});

it("ignores a press meant for the step before", () => {
  vi.useFakeTimers();
  render({ active: team("in_room"), next });
  const { onStageAction } = render({ active: team("presenting"), next });
  press("endPresentation");
  expect(onStageAction).not.toHaveBeenCalled();
  act(() => void vi.advanceTimersByTime(1000));
  press("endPresentation");
  expect(onStageAction).toHaveBeenCalledOnce();
});

it("pauses and resumes beside the clock, only while presenting (#926)", () => {
  const paused = team("presenting", { presentation_paused_at: new Date().toISOString() });
  const { onStageAction } = render({ active: paused });
  press("resumePresentationTimer");
  expect(onStageAction).toHaveBeenCalledWith(paused, "resume-timer", "resumePresentationTimer");
  const running = render({ active: team("presenting") });
  press("pausePresentationTimer");
  expect(running.onStageAction).toHaveBeenCalledWith(
    team("presenting"),
    "pause-timer",
    "pausePresentationTimer",
  );
  render({ active: team("in_room") });
  expect(button("pausePresentationTimer")).toBeNull();
});

it("keeps the presentation clock at zero until it starts (H32)", () => {
  const clock = (entry: QueueEntry) => {
    act(() =>
      dom.root.render(
        <BigTeamClock entry={entry} preparationSeconds={120} presentationMinutes={6} />,
      ),
    );
    return dom.container.querySelector(judgingAnchorSelector("timers"))?.textContent;
  };
  const waiting = clock(
    team("in_room", { room_entered_at: new Date(Date.now() - 65_000).toISOString() }),
  );
  expect(waiting).toContain("06:00");
  expect(waiting).toContain("presentationNotStarted");
  expect(waiting).toMatch(/preparationTime 01:0\d/);
  const started = clock(
    team("presenting", {
      presentation_started_at: new Date(Date.now() - 65_000).toISOString(),
      presentation_total_seconds: 360,
    }),
  );
  expect(started).toMatch(/^04:5\d/);
});
