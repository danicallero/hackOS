import type { Page } from "@playwright/test";

/**
 * What a screen says twice, or shows without need (docs/design/ui-standard.md § Coherence, H55).
 * It reads what is drawn, not the source: each part is right alone and they clash once composed.
 */
export function coherenceProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const main = document.querySelector("main") ?? document.body;
    const drawn = (element: Element) => {
      const box = element.getBoundingClientRect();
      return box.width > 1 && box.height > 1 && getComputedStyle(element).visibility !== "hidden";
    };
    const visible = (selector: string) =>
      [...main.querySelectorAll(selector)].filter(
        (element) => drawn(element) && !element.closest(".sr-only"),
      );
    const text = (element: Element) => (element.textContent ?? "").replace(/\s+/g, " ").trim();
    const repeated = (names: string[]) => [
      ...new Set(names.filter((name, index) => name && names.indexOf(name) !== index)),
    ];

    const oncePerRow = "li, tr, article, nav, [role=row], [role=group], [role=radiogroup]";
    const actions = visible("button, a[data-slot=button]").filter(
      (element) => !element.closest(oncePerRow),
    );
    for (const name of repeated(
      actions.map((element) => element.getAttribute("aria-label") ?? text(element)),
    ))
      problems.push(`two buttons named "${name}"`);

    const added = visible("td[colspan] > button").map(text);
    for (const element of actions)
      if (added.includes(text(element)))
        problems.push(`"${text(element)}" above the table and in its last row`);

    const locked = visible(
      "button:disabled, input:disabled, textarea:disabled, fieldset:disabled:has([type=radio])",
    );
    if (locked.length > 12)
      problems.push(`${locked.length} disabled controls; say the state in words`);

    for (const search of visible("[data-slot=list-toolbar] input[type=search]")) {
      const { width } = search.getBoundingClientRect();
      if (width < 130) problems.push(`a search ${Math.round(width)} px wide`);
    }

    for (const failure of visible("[role=alert] [data-slot=empty-state]"))
      problems.push(`"${text(failure)}" instead of the content`);

    for (const split of visible("[data-slot=split-button]")) {
      const [action, arrow] = [...split.querySelectorAll("button")].map((half) =>
        getComputedStyle(half),
      );
      if (action.borderTopRightRadius !== "0px" || arrow.borderTopLeftRadius !== "0px")
        problems.push(`"${text(split)}" drawn as two buttons`);
    }

    const headings = visible("h1, h2, h3").filter((heading) => !heading.closest("li, article"));
    for (const name of repeated(headings.map(text))) problems.push(`the heading "${name}" twice`);
    const view = main.querySelector("[data-slot=underline-nav] [aria-current=page]");
    for (const heading of headings)
      if (view && heading.tagName !== "H1" && text(heading) === text(view))
        problems.push(`the heading "${text(heading)}" repeats the open view`);

    for (const chip of visible("[data-slot=count-chip]"))
      if (text(chip) === "0")
        problems.push(`a count of zero in "${text(chip.parentElement ?? chip)}"`);

    const empties = visible("[data-slot=empty-state]");
    for (const state of empties)
      if (empties.length > 1 && Number.parseFloat(getComputedStyle(state).minHeight) > 0)
        problems.push(`"${text(state)}" as tall as a page, in a section`);
    for (const art of repeated(empties.map((state) => state.getAttribute("data-empty-art") ?? "")))
      problems.push(`the drawing "${art}" twice`);

    for (const field of visible("input, textarea") as (HTMLInputElement | HTMLTextAreaElement)[]) {
      const label = [...(field.labels ?? [])].find(
        (candidate) => drawn(candidate) && !candidate.closest(".sr-only"),
      );
      if (label && field.placeholder && text(label) === field.placeholder)
        problems.push(`a placeholder that repeats its label, "${field.placeholder}"`);
      if (field.type === "search" && /(…|\.{3})$/.test(field.placeholder))
        problems.push(`an ellipsis in the search "${field.placeholder}"`);
    }

    for (const element of visible("*"))
      if (
        getComputedStyle(element).textTransform === "uppercase" &&
        [...element.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        )
      )
        problems.push(`"${text(element)}" in capitals`);

    const isField = (element: Element) =>
      drawn(element) &&
      element.querySelectorAll("label").length === 1 &&
      element.querySelector("input:not([type=checkbox], [type=radio]), textarea, [role=combobox]");
    for (const parent of new Set(
      visible("label").map((label) => label.closest("div")?.parentElement),
    ))
      for (const field of parent ? [...parent.children].filter(isField) : []) {
        const { paddingTop, borderTopWidth } = getComputedStyle(field);
        const uneven = [...(parent?.children ?? [])].some(
          (other) => isField(other) && getComputedStyle(other).paddingTop !== paddingTop,
        );
        if (uneven && paddingTop !== "0px" && borderTopWidth === "0px")
          problems.push(`the field "${text(field.querySelector("label") ?? field)}" set apart`);
      }

    const header = main.querySelector("[data-slot=page-header]");
    const views = header?.querySelector("[data-slot=underline-nav]");
    if (header && views) {
      const end = views.getBoundingClientRect().bottom;
      const gaps = visible("*")
        .filter((element) => {
          if (header.contains(element) || element.contains(header)) return false;
          const style = getComputedStyle(element);
          const paints =
            style.borderTopWidth !== "0px" ||
            style.backgroundColor !== "rgba(0, 0, 0, 0)" ||
            [...element.childNodes].some(
              (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            );
          return paints || element.matches("li, tr, [data-slot=empty-state]");
        })
        .map((element) => Math.round(element.getBoundingClientRect().top - end))
        .filter((gap) => gap >= 0);
      const gap = Math.min(...gaps);
      // A heading and a table header start 16 px below too, plus the room above their text. On touch
      // their row is 44 px instead of 36, so there is 4 more.
      const most = matchMedia("(pointer: coarse)").matches ? 28 : 24;
      if (gaps.length > 0 && (gap < 16 || gap > most))
        problems.push(`the content starts ${gap} px below the views`);
    }
    return problems;
  });
}
