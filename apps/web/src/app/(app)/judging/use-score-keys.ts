"use client";

// H36

import { answered } from "@hackos/shared/judging-scores";
import type { AnswerValue, Question } from "@hackos/shared/questions";
import { useEffect, useEffectEvent, useRef } from "react";
import { type Answers, focusQuestion } from "@/lib/question-answers";
import { isEditableTarget } from "@/lib/shortcuts";

/** A second digit this soon continues the number: 1 and 0 are a 10. */
const NUMBER_MS = 700;
/** The team may have just changed under a judge who was still pressing keys for the one before. */
const SETTLE_MS = 1500;

type Scale = Extract<Question, { kind: "scale" }>;

/** The scales drawn as buttons; a wider one is a box that takes digits by itself. */
export const takesKeys = (question: Question): question is Scale =>
  question.kind === "scale" && question.max - question.min <= 10;

const focusedKey = () =>
  document.activeElement?.closest<HTMLElement>("[data-question]")?.dataset.question;

/** A digit scores the question in focus, or else the first one without a score. */
export function useScoreKeys({
  enabled,
  questions,
  scores,
  onScore,
  onUsed,
}: {
  enabled: boolean;
  questions: Question[];
  scores: Answers;
  onScore: (question: Question, value: AnswerValue) => void;
  onUsed: () => void;
}) {
  const typed = useRef({ key: "", text: "", at: 0 });
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.repeat || event.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey || isEditableTarget(event.target)) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
    if (event.key === "Enter") return next(event);
    if (!/^\d$/.test(event.key) || Date.now() - shownAt.current < SETTLE_MS) return;
    const inFocus = questions.find((question) => question.key === focusedKey());
    const question =
      inFocus ??
      questions.find((candidate) => takesKeys(candidate) && !answered(scores[candidate.key]));
    if (!question || !takesKeys(question)) return;
    const { key, text, at } = typed.current;
    const longer = key === question.key && Date.now() - at < NUMBER_MS ? text + event.key : "";
    const fits = (digits: string) =>
      digits !== "" && Number(digits) >= question.min && Number(digits) <= question.max;
    const number = fits(longer) ? longer : event.key;
    typed.current = { key: question.key, text: number, at: Date.now() };
    if (!fits(number)) return;
    event.preventDefault();
    onScore(question, Number(number));
    onUsed();
    focusScore(question.key, number);
  });

  /** Only from the chosen score: on any other button, Enter is what presses it. */
  const next = (event: KeyboardEvent) => {
    if (document.activeElement?.getAttribute("aria-pressed") !== "true") return;
    const index = questions.findIndex((question) => question.key === focusedKey());
    const following = questions[index + 1];
    if (index < 0 || !following) return;
    event.preventDefault();
    focusQuestion(following);
  };

  useEffect(() => {
    if (!enabled) return;
    const listener = (event: KeyboardEvent) => onKey(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [enabled]);
}

function focusScore(key: string, score: string) {
  const frame = [...document.querySelectorAll<HTMLElement>("[data-question]")].find(
    (candidate) => candidate.dataset.question === key,
  );
  [...(frame?.querySelectorAll<HTMLElement>("button[aria-pressed]") ?? [])]
    .find((button) => button.textContent === score)
    ?.focus();
}
