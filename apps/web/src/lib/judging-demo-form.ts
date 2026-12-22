/**
 * H39, H44: session storage keeps the form in the tab and never sends it; a
 * script-opened tab starts with a copy.
 */

import { type Question, questionnaireSchema } from "@hackos/shared/questions";

const STORAGE_KEY = "judging-demo-form";
const FORM_PARAM = "form";
const DEMO_PATH = "/judging/demo";

export interface JudgingDemoForm {
  title?: string;
  questions: Question[];
}

/** False when the browser blocked the tab or its storage. */
export function openJudgingDemo(form: JudgingDemoForm): boolean {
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

/** Null when the demo must use its own form. */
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

/** The editor is then still open in another tab. */
export function isFromBuilder(params: Pick<URLSearchParams, "get">): boolean {
  return params.get(FORM_PARAM) === "builder";
}

/** Undefined: the demo's own form. Null: one was asked for and this tab lacks it. */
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
