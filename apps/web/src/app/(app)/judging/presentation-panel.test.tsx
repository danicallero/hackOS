import { fireEvent, getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { QueueEntry } from "@/lib/queue";
import { judgingAnchorSelector } from "./judging-anchors";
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
        entry={{ id: 7, repo_name: "Team", status: "in_room" } as QueueEntry}
        challenge={null}
        canJudge
        busy={null}
        preparationSeconds={120}
        presentationMinutes={6}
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

// #926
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

it("starts the presentation of the team in the room (H32)", () => {
  const onEntryAction = render({ status: "in_room", presentation_started_at: null });
  fireEvent.click(getByRole(container, "button", { name: "startPresentation" }));
  expect(onEntryAction).toHaveBeenCalledWith(
    expect.objectContaining({ id: 7 }),
    "start",
    undefined,
    "presentationStarted",
  );
});

it("keeps the presentation clock at zero until it starts (H32)", () => {
  renderPanel({
    entry: {
      id: 7,
      repo_name: "Team",
      status: "in_room",
      room_entered_at: new Date(Date.now() - 65_000).toISOString(),
    } as QueueEntry,
  });
  const clock = container.querySelector(judgingAnchorSelector("timers"))?.textContent;
  expect(clock).toContain("00:00/ 06:00");
  expect(clock).toContain("presentationNotStarted");
  expect(clock).toMatch(/preparationTime 01:0\d/);
  expect(queryByRole(container, "button", { name: "endPresentation" })).toBeNull();
});

it("ends a started presentation without asking (H36)", () => {
  const onEntryAction = render({ status: "presenting" });
  expect(container.textContent).not.toContain("presentationNotStarted");
  fireEvent.click(getByRole(container, "button", { name: "endPresentation" }));
  expect(onEntryAction).toHaveBeenCalledWith(
    expect.objectContaining({ id: 7 }),
    "complete",
    undefined,
    "presentationEnded",
  );
});
