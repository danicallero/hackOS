/**
 * Hands a judging form, saved or not, from its builder to a demo in a new tab
 * (H39, H44). A tab opened by script starts with a copy of this one's session
 * storage, so the form lives as long as that tab and is never sent anywhere.
 */

import { type Question, questionnaireSchema } from "@hackos/shared/questions";

const STORAGE_KEY = "judging-demo-form";
const FORM_PARAM = "form";

/** False when the browser blocked the tab or its storage. */
export function openJudgingDemo(questions: Question[]): boolean {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(questions));
    const opened = window.open(`/judging/demo?${FORM_PARAM}=builder`, "_blank");
    window.sessionStorage.removeItem(STORAGE_KEY);
    return opened !== null;
  } catch {
    return false;
  }
}

/** Undefined: the demo's own form. Null: one was asked for and this tab does not have it. */
export function readJudgingDemoForm(
  params: Pick<URLSearchParams, "has">,
): Question[] | null | undefined {
  if (!params.has(FORM_PARAM)) return undefined;
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null");
    return questionnaireSchema.safeParse(stored).data ?? null;
  } catch {
    return null;
  }
}
