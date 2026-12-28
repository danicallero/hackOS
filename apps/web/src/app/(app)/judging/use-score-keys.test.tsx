import type { Question } from "@hackos/shared/questions";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Answers } from "@/lib/question-answers";
import { setupReactRoot } from "@/test/react-root";
import { EvaluationSheet } from "./evaluation-sheet";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t, language: "en" }) }));

const dom = setupReactRoot();
const scale = (key: string) =>
  ({ key, kind: "scale", min: 0, max: 10, required: true, label: { en: key } }) as Question;
const questions = [scale("impact"), scale("design")];
let scores: Answers;
let user: ReturnType<typeof userEvent.setup>;

function Sheet() {
  const [answers, setAnswers] = useState<Answers>({});
  scores = answers;
  return (
    <>
      <textarea />
      <EvaluationSheet
        keys
        questions={questions}
        scores={answers}
        notes=""
        problems={new Map()}
        disabled={false}
        onScore={(question, value) =>
          setAnswers((current) => ({ ...current, [question.key]: value }))
        }
        onNotes={() => {}}
      />
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  user = userEvent.setup();
  act(() => dom.root.render(<Sheet />));
});
afterEach(() => vi.useRealTimers());
const settle = () => vi.advanceTimersByTime(2000);
const type = (keys: string) => act(async () => user.keyboard(keys));

// H36
it("scores with the number keys and goes on with Enter", async () => {
  settle();
  await type("7");
  expect(scores).toEqual({ impact: 7 });
  settle();
  await type("8{Enter}");
  await type("10");
  expect(scores).toEqual({ impact: 8, design: 10 });
});

it("leaves the keys alone while writing, and right after the team changes", async () => {
  await type("7");
  expect(scores).toEqual({});
  settle();
  await act(async () => user.click(dom.container.querySelector("textarea") as HTMLElement));
  await type("7");
  expect(scores).toEqual({});
});
