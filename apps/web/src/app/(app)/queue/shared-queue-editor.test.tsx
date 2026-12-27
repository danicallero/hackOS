import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SharedQueueEditor } from "./shared-queue-editor";

// H46

const queue = vi.hoisted(() => ({
  previewQueueGroupMerge: vi.fn(),
  mergeQueueGroups: vi.fn(),
  updateQueueGroup: vi.fn(),
}));
vi.mock("@/lib/queue", () => queue);
type Form = { questions: { key: string }[]; scoring: string };
vi.mock("@/components/forms/judging-form-editor", () => ({
  JudgingFormEditor: ({ value, onChange }: { value: Form; onChange: (next: Form) => void }) => (
    <>
      <button
        type="button"
        data-testid="builder"
        onClick={() => onChange({ ...value, questions: [...value.questions] })}
      >
        {value.questions.map((question) => question.key).join(",")}
      </button>
      <button type="button" onClick={() => onChange({ ...value, scoring: "room_scorer" })}>
        one scorer
      </button>
    </>
  ),
}));
vi.mock("@/components/forms/questionnaire-builder", () => ({
  TryJudgingForm: () => null,
  normalizeQuestions: (questions: unknown) => questions,
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn() }, showErrorToast: vi.fn() }));
const t = (key: string) => key;
vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const merged = (keys: string[]) => ({
  questions: keys.map((key) => ({ key })),
  duplicatesDropped: 0,
  renamedKeys: [],
  scoring: "each_judge",
});

let container: HTMLDivElement;
let root: Root;
const onCreated = vi.fn().mockResolvedValue(undefined);

beforeEach(async () => {
  queue.previewQueueGroupMerge
    .mockReset()
    .mockImplementation(async (_: number, ids: number[]) => merged(ids.map((id) => `q${id}`)));
  queue.mergeQueueGroups.mockReset().mockResolvedValue({ id: 40 });
  queue.updateQueueGroup.mockReset().mockResolvedValue({});
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <SharedQueueEditor
        open
        enterprise={{ id: 9, name: "Acme" }}
        challenges={[
          { id: 1, title: "Alpha" },
          { id: 2, title: "Beta" },
          { id: 3, title: "Gamma" },
        ]}
        onClose={vi.fn()}
        onCreated={onCreated}
      />,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === text);
const toggle = (id: number) =>
  act(async () => document.querySelector<HTMLButtonElement>(`#queue-challenge-${id}`)?.click());
const builder = () => document.querySelector<HTMLButtonElement>('[data-testid="builder"]');

describe("SharedQueueEditor", () => {
  it("shows the challenges and the merged form in one panel, then creates the queue", async () => {
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(builder()?.textContent).toBe("q1,q2,q3");
    await toggle(3);
    expect(builder()?.textContent).toBe("q1,q2");
    await act(async () => button("addSharedQueue")?.click());
    expect(queue.mergeQueueGroups).toHaveBeenCalledWith(9, {
      challengeIds: [1, 2],
      displayName: "sharedQueueDefaultName",
    });
    expect(queue.updateQueueGroup).not.toHaveBeenCalled();
    expect(onCreated).toHaveBeenCalled();
  });

  it("keeps an edited form when the challenges change and offers to rebuild it", async () => {
    await act(async () => builder()?.click());
    await toggle(3);
    expect(queue.previewQueueGroupMerge).toHaveBeenCalledTimes(1);
    expect(builder()?.textContent).toBe("q1,q2,q3");
    expect(document.body.textContent).toContain("sharedQueueFormOutdated");
    await act(async () => button("addSharedQueue")?.click());
    expect(queue.mergeQueueGroups).not.toHaveBeenCalled();
    await act(async () => button("sharedQueueRebuildForm")?.click());
    expect(builder()?.textContent).toBe("q1,q2");
    await act(async () => button("addSharedQueue")?.click());
    expect(queue.mergeQueueGroups).toHaveBeenCalled();
  });

  it("sends who scores only when it differs from what the merge gives (H36, H46)", async () => {
    await act(async () => button("one scorer")?.click());
    await act(async () => button("addSharedQueue")?.click());
    expect(queue.updateQueueGroup).toHaveBeenCalledWith(40, { scoring: "room_scorer" });
  });

  it("drops a failed preview's error when the original selection is restored (H46)", async () => {
    await act(async () => builder()?.click());
    queue.previewQueueGroupMerge.mockRejectedValueOnce(new Error("boom"));
    await toggle(3);
    await act(async () => button("sharedQueueRebuildForm")?.click());
    expect(builder()).toBeNull();
    await toggle(3);
    expect(builder()?.textContent).toBe("q1,q2,q3");
  });
});
