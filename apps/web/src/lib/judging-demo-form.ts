/**
 * Hands a judging form, saved or not, to the demo (H39, H44). It travels in the
 * tab's session storage, so it lives as long as that tab and is never sent
 * anywhere. A tab opened by script starts with a copy of its opener's storage.
 */

import { type Question, questionnaireSchema } from "@hackos/shared/questions";

const STORAGE_KEY = "judging-demo-form";
const FORM_PARAM = "form";
const DEMO_PATH = "/judging/demo";

export interface JudgingDemoForm {
  /** The challenge or shared queue it belongs to, when it has a name yet. */
  title?: string;
  questions: Question[];
}

/** Opens the demo in a new tab. False when the browser blocked it or its storage. */
export function openJudgingDemo(form: JudgingDemoForm): boolean {
  // Nothing to try yet: the demo has a form of its own.
  if (form.questions.length === 0) return window.open(DEMO_PATH, "_blank") !== null;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(form));
    const opened = window.open(`${DEMO_PATH}?${FORM_PARAM}=builder`, "_blank");
    window.sessionStorage.removeItem(STORAGE_KEY);
    return opened !== null;
  } catch {
    return false;
  }
}

/** Where to go in this tab to practise with a form; null if it has to be the demo's own. */
export function judgingDemoHref(form: JudgingDemoForm): string | null {
  if (form.questions.length === 0 || !questionnaireSchema.safeParse(form.questions).success)
    return null;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(form));
    return `${DEMO_PATH}?${FORM_PARAM}=room`;
  } catch {
    return null;
  }
}

/** Whether the demo was opened from a form's editor, which is still in another tab. */
export function isFromBuilder(params: Pick<URLSearchParams, "get">): boolean {
  return params.get(FORM_PARAM) === "builder";
}

/** Undefined: the demo's own form. Null: one was asked for and this tab does not have it. */
export function readJudgingDemoForm(
  params: Pick<URLSearchParams, "get">,
): JudgingDemoForm | null | undefined {
  if (params.get(FORM_PARAM) === null) return undefined;
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    const questions = questionnaireSchema.safeParse(stored?.questions).data;
    if (!questions) return null;
    return { title: typeof stored.title === "string" ? stored.title : undefined, questions };
  } catch {
    return null;
  }
}
