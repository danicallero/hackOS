import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import type { Question } from "@hackos/shared/questions";
import { fireEvent, getByLabelText, getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { AttemptReview, QueueEntry } from "@/lib/queue";
import { attemptReview } from "@/test/room-view";
import { ReviewForm } from "./review-form";

const queue = vi.hoisted(() => ({
  getReview: vi.fn(),
  getSessions: vi.fn(),
  openSession: vi.fn(),
  closeSession: vi.fn(),
  takeOverScoring: vi.fn(),
  saveReview: vi.fn(),
}));
vi.mock("@/lib/queue", () => queue);
window.matchMedia = ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
})) as unknown as typeof window.matchMedia;
vi.mock("@/lib/use-event-source", () => ({ useEventSource: vi.fn() }));
const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
const panel: Question[] = [
  {
    key: "score",
    kind: "scale",
    label: { en: "Score", es: "Score", gl: "Score" },
    min: 0,
    max: 10,
    required: false,
  },
  {
    key: "text",
    kind: "short_text",
    maxLength: 1000,
    label: { en: "Text", es: "Text", gl: "Text" },
    required: false,
  },
];
const entry = { id: 501 } as QueueEntry;
let container: HTMLDivElement;
let root: Root;
const form = (props: Partial<React.ComponentProps<typeof ReviewForm>> = {}) => (
  <ReviewForm entry={entry} challenge={null} panel={panel} roomId={7} canJudge {...props} />
);
const show = (props: Partial<React.ComponentProps<typeof ReviewForm>> = {}) =>
  act(async () => root.render(form(props)));
const team = (id: number, status = "presenting") => ({ id, status }) as QueueEntry;
const press = (name: string) =>
  act(async () => fireEvent.click(getByRole(document.body, "button", { name })));
const write = (label: string, value: string) =>
  act(async () =>
    fireEvent.change(getByRole(document.body, "textbox", { name: label }), { target: { value } }),
  );
const waitPastAutosave = () => act(() => vi.advanceTimersByTimeAsync(900));
const footer = () => container.querySelector("footer")?.textContent;
const header = () => container.querySelector("header")?.textContent;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** The server keeps what it is sent, as the real one does. */
function serve(review: AttemptReview) {
  let held = review;
  queue.getReview.mockImplementation(async () => held);
  queue.saveReview.mockImplementation(async (_: number, patch: Partial<AttemptReview>) => {
    held = { ...held, ...patch, scores: { ...held.scores, ...patch.scores } };
    return held;
  });
}

beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.resetAllMocks();
  serve(attemptReview());
  queue.getSessions.mockResolvedValue([]);
  queue.openSession.mockResolvedValue(null);
  queue.closeSession.mockResolvedValue(null);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await show();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

it("saves only what changed, by itself (H36)", async () => {
  const saved = deferred<AttemptReview>();
  queue.saveReview.mockReturnValueOnce(saved.promise);
  await press("6");
  expect(footer()).toContain("unsavedChanges");
  await waitPastAutosave();
  await act(async () => saved.resolve(attemptReview({ scores: { score: 6 } })));
  expect(queue.saveReview.mock.calls).toEqual([[501, { scores: { score: 6 } }]]);
  expect(footer()).toContain("saved");
  await write("privateNotesLabel", "Good demo");
  await waitPastAutosave();
  expect(queue.saveReview).toHaveBeenLastCalledWith(501, { privateNotes: "Good demo" });
});

it("keeps edits made while a previous save is in flight (H36)", async () => {
  let finish!: (value: AttemptReview) => void;
  queue.saveReview.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await press("6");
  await waitPastAutosave();
  await press("7");
  await act(async () => finish(attemptReview({ scores: { score: 6 } })));
  await waitPastAutosave();
  expect(queue.saveReview).toHaveBeenLastCalledWith(501, { scores: { score: 7 } });
});

it("does not reload local edits when the room read model refreshes (H36)", async () => {
  await press("6");
  await show({ entry: { ...entry }, panel: [...panel] });
  expect(queue.getReview).toHaveBeenCalledTimes(1);
  await waitPastAutosave();
  expect(queue.saveReview).toHaveBeenCalledWith(501, { scores: { score: 6 } });
});

it.each([
  ["reusing the form", undefined],
  ["remounting the form by entry key", 502],
])("saves edits from the debounce window when switching entries by %s (#1014)", async (_, key) => {
  await press("6");
  await act(async () => root.render(<div key={key}>{form({ entry: team(502) })}</div>));
  await waitPastAutosave();
  expect(queue.saveReview.mock.calls).toEqual([[501, { scores: { score: 6 } }]]);
  expect(queue.closeSession).toHaveBeenCalledWith(501);
});

it("ignores a late review response for a previous entry (#1014)", async () => {
  const first = deferred<object>();
  const second = deferred<object>();
  queue.getReview.mockImplementation((id: number) => (id === 502 ? first.promise : second.promise));
  await show({ entry: team(502) });
  await show({ entry: team(503) });
  await act(async () => second.resolve(attemptReview({ notes: "Team B" })));
  await act(async () => first.resolve(attemptReview({ notes: "Team A", scores: { score: 9 } })));
  expect((getByLabelText(document.body, "notesLabel") as HTMLTextAreaElement).value).toBe("Team B");
  expect(document.body.querySelector('[aria-pressed="true"]')).toBeNull();
});

it("keeps a failed autosave visible with a retry until a save succeeds (#1014)", async () => {
  const atRisk = vi.fn();
  await show({ onUnsavedEditsAtRisk: atRisk });
  queue.saveReview.mockRejectedValueOnce(new Error("Save failed"));
  await press("6");
  await waitPastAutosave();
  await press("7");
  await waitPastAutosave();
  expect(queue.saveReview).toHaveBeenCalledTimes(1);
  expect(getByRole(document.body, "alert").textContent).toContain("couldNotSaveReview");
  expect(atRisk).toHaveBeenLastCalledWith(true);
  await press("retry");
  expect(queue.saveReview).toHaveBeenLastCalledWith(501, { scores: { score: 7 } });
  expect(document.body.querySelector('[role="alert"]')).toBeNull();
  expect(atRisk).toHaveBeenLastCalledWith(false);
});

it("counts what is left, and once the team has finished says which one (H36)", async () => {
  const required = panel.map((question) => ({ ...question, required: question.key === "score" }));
  await show({ entry: team(502), panel: required });
  expect(header()).toContain("evaluationEmpty");
  await write("Text", "Clear");
  expect(header()).toContain("answersLeftOne");
  expect(document.body.textContent).not.toContain("answerMissing");
  await show({ entry: team(502, "completed"), panel: required });
  expect(container.querySelector('[data-question="score"]')?.textContent).toContain(
    "answerMissing",
  );
  expect(container.querySelector('[data-question="text"]')?.textContent).not.toContain(
    "answerMissing",
  );
  await press("0");
  expect(header()).toContain("evaluationComplete");
  expect(document.body.textContent).not.toContain("answerMissing");
  await waitPastAutosave();
  expect(queue.saveReview).toHaveBeenLastCalledWith(502, { scores: { score: 0, text: "Clear" } });
});

it("does not send a number out of its range (H36)", async () => {
  const users: Question = {
    key: "users",
    kind: "integer",
    min: 0,
    max: 500,
    label: { en: "Users", es: "Users", gl: "Users" },
    required: true,
  };
  await show({ entry: team(502), panel: [users] });
  await act(async () =>
    fireEvent.change(getByRole(document.body, "spinbutton"), { target: { value: "900" } }),
  );
  await waitPastAutosave();
  expect(document.body.textContent).toContain("numberBetween");
  expect(queue.saveReview).not.toHaveBeenCalled();
});

it("shows the total only once every weighted criterion is scored (H36)", async () => {
  const weighted = [
    { ...panel[0], weight: 70 },
    { ...panel[0], key: "other", min: 20, max: 24, weight: 30 },
  ] as Question[];
  await show({ entry: team(502), panel: weighted });
  await press("5");
  expect(header()).not.toContain("totalOutOf100");
  await press("24");
  expect(header()).toContain("totalOutOf100");
});

const watched = attemptReview({
  scoring: "room_scorer",
  scorer: { id: 9, name: "Ada", surname: "L" },
  editable: false,
  scores: { score: 8 },
  private_notes: "Mine",
});

it("lets the other judges watch, keep their own notes and take over (H36)", async () => {
  serve(watched);
  queue.takeOverScoring.mockImplementation(async () =>
    serve({ ...watched, editable: true, scorer: { id: 1, name: "Me", surname: "" } }),
  );
  await show({ entry: team(502) });
  expect(document.body.textContent).toContain("judgeIsScoring");
  expect(queryByRole(document.body, "button", { name: "8" })).toBeNull();
  await write("privateNotesLabel", "Ask about data");
  await waitPastAutosave();
  expect(queue.saveReview).toHaveBeenLastCalledWith(502, { privateNotes: "Ask about data" });

  await press("takeOverScoring");
  expect(queue.takeOverScoring).toHaveBeenCalledWith(7);
  expect(getByRole(document.body, "button", { name: "8" }).getAttribute("aria-pressed")).toBe(
    "true",
  );
});

it("turns into the scorer's view when someone takes over, and shows the lost text (H36)", async () => {
  await write("Text", "Half a thought");
  queue.saveReview.mockRejectedValueOnce(
    new ApiError(409, "conflict", "Not the scorer", { code: ERROR_REASONS.NOT_THE_SCORER }),
  );
  serveOnce(watched);
  await waitPastAutosave();
  expect(document.body.textContent).toContain("judgeIsScoring");
  expect(document.body.textContent).toContain("Half a thought");
  await waitPastAutosave();
  expect(queue.saveReview).toHaveBeenCalledTimes(1);
});
function serveOnce(review: AttemptReview) {
  queue.getReview.mockResolvedValue(review);
}

it("keeps the other judges' answers out of sight until this one is complete (H36)", async () => {
  const peer = { judge_id: 9, name: "Ada", surname: "L", complete: true };
  serve(attemptReview({ peers: [{ ...peer, answers: null }] }));
  await show({ entry: team(502) });
  expect(document.body.textContent).toContain("peersHiddenUntilFinished");
  serve(
    attemptReview({
      status: "submitted",
      peers: [{ ...peer, answers: { scores: { score: 3 }, notes: "Too slow", total: null } }],
    }),
  );
  await show({ entry: team(503) });
  expect(document.body.textContent).not.toContain("peersHiddenUntilFinished");
  expect(container.querySelector("table")?.textContent).toContain("Too slow");
});

it("warns that the presentation has not started once the judge scores, and starts it (H32)", async () => {
  const onStart = vi.fn();
  // The desk has its own bar for this.
  await show({ entry: team(503, "in_room"), onStart, layout: ({ form }) => form });
  await press("6");
  expect(document.body.textContent).not.toContain("submitReviewNotStarted");
  await show({ entry: team(504, "in_room"), onStart });
  expect(document.body.textContent).toContain("submitReviewNotStarted");
  expect(queryByRole(document.body, "alert")).toBeNull();
  await press("6");
  expect(getByRole(document.body, "alert").textContent).toContain("submitReviewNotStarted");
  // Completing the evaluation does not start the presentation either.
  serve(attemptReview({ status: "submitted" }));
  await waitPastAutosave();
  expect(getByRole(document.body, "alert").textContent).toContain("submitReviewNotStarted");
  await press("startPresentation");
  expect(onStart).toHaveBeenCalledOnce();
});
