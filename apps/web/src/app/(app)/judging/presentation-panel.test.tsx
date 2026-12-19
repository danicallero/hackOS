import { fireEvent, getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { QueueEntry } from "@/lib/queue";
import { PresentationPanel } from "./presentation-panel";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t }) }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ can: () => false }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

type PanelProps = React.ComponentProps<typeof PresentationPanel>;

function renderPanel(props: Partial<PanelProps>) {
  act(() =>
    root.render(
      <PresentationPanel
        entry={null}
        challenge={null}
        waitingRoomCount={0}
        firstCalledEntry={null}
        isPaused={false}
        isFinished={false}
        canViewResults={false}
        canJudge
        canOperate={false}
        canPause
        busy={null}
        presentationSeconds={null}
        preparationSeconds={120}
        onResume={vi.fn()}
        onEntryAction={vi.fn()}
        {...props}
      />,
    ),
  );
}

function render(entry: Partial<QueueEntry>, onEntryAction = vi.fn()) {
  renderPanel({
    entry: {
      id: 7,
      repo_name: "Team",
      presentation_started_at: new Date().toISOString(),
      ...entry,
    } as QueueEntry,
    onEntryAction,
  });
  return onEntryAction;
}

// #926: the timer control follows the shared judging state machine.
it("offers resume for a paused presentation and sends that one action", () => {
  const onEntryAction = render({
    status: "presenting",
    presentation_paused_at: new Date().toISOString(),
  });
  fireEvent.click(getByRole(container, "button", { name: "resumePresentationTimer" }));
  expect(onEntryAction).toHaveBeenCalledWith(
    expect.objectContaining({ id: 7 }),
    "resume-timer",
    undefined,
    "resumePresentationTimer",
  );
});

it("hides the timer control outside a legal presenting state", () => {
  render({ status: "completed" });
  expect(queryByRole(container, "button", { name: "pausePresentationTimer" })).toBeNull();
  expect(queryByRole(container, "button", { name: "resumePresentationTimer" })).toBeNull();
});

it("says the room is paused and resumes it instead of waiting for a team (H35)", () => {
  const onResume = vi.fn();
  renderPanel({ isPaused: true, onResume });
  expect(container.textContent).toContain("roomIsPaused");
  expect(container.textContent).not.toContain("waitingForNextTeam");
  fireEvent.click(getByRole(container, "button", { name: "resume" }));
  expect(onResume).toHaveBeenCalledOnce();
});

it("offers no resume to someone the pause route would refuse (H35)", () => {
  renderPanel({ isPaused: true, canPause: false });
  expect(queryByRole(container, "button", { name: "resume" })).toBeNull();
});

it("keeps the team inside on screen while the room is paused (H35)", () => {
  renderPanel({ isPaused: true, entry: { id: 7, repo_name: "Team", status: "in_room" } as never });
  expect(container.textContent).not.toContain("roomIsPaused");
  expect(queryByRole(container, "button", { name: "start" })).not.toBeNull();
});

it("ends the queue with the results, only for who can open them (H40)", () => {
  renderPanel({ isFinished: true, isPaused: true });
  expect(container.textContent).toContain("noTeamsLeftToEvaluate");
  expect(container.textContent).not.toContain("callNextTeamPrompt");
  expect(queryByRole(container, "link")).toBeNull();
  renderPanel({ isFinished: true, canViewResults: true });
  expect(getByRole(container, "link").getAttribute("href")).toBe("/queue/reviews");
});
