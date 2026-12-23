import { useLayoutEffect, useRef } from "react";

const PHONE = "(width < 48rem)";

/**
 * docs/ui-standard.md §2: on a phone, or in a column of any width with `everywhere`, the actions
 * stay on the title's row. Labels become icons, the
 * secondary ones first; if that is not enough the actions take their own row, with their labels.
 */
export function useCompactActions<T extends HTMLElement>({ everywhere = false } = {}) {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const row = ref.current;
    const group = row?.querySelector<HTMLElement>("[data-slot=action-group]");
    if (!row || !group) return;
    const phone = window.matchMedia(PHONE);
    const applies = () => everywhere || phone.matches;
    const heading = row.querySelector<HTMLElement>("h1, h2");
    // Beside a status the heading is inline, and an inline box always measures 0.
    const title = heading?.closest<HTMLElement>("[data-slot=title-line]") ?? heading;
    const buttons = () => [...group.querySelectorAll<HTMLElement>("[data-variant][data-size]")];

    const compact = (include: (button: HTMLElement) => boolean) => {
      for (const button of buttons()) {
        const named =
          button.firstChild instanceof SVGElement &&
          button.childNodes.length > 1 &&
          include(button);
        if (named) button.title = button.textContent ?? "";
        else if (button.hasAttribute("data-icon-only")) button.removeAttribute("title");
        button.toggleAttribute("data-icon-only", named);
      }
    };
    const oneRow = () => {
      const middles = buttons()
        .map((button) => button.getBoundingClientRect())
        .filter((box) => box.width > 0)
        .map((box) => box.top + box.height / 2);
      return Math.max(...middles) - Math.min(...middles) < 8 || middles.length === 0;
    };
    const titleFits = (lines: number) => {
      if (!title) return true;
      title.style.overflowWrap = "normal";
      const wholeWords = title.scrollWidth <= title.clientWidth;
      const height = title.clientHeight;
      title.style.overflowWrap = "";
      return (
        wholeWords && height < (lines + 0.5) * Number.parseFloat(getComputedStyle(title).lineHeight)
      );
    };
    // Beside a logo the actions have a bar of their own, and the title is under it.
    const ownBar = () => getComputedStyle(row).display === "grid";
    const beside = () =>
      !title || group.getBoundingClientRect().top < title.getBoundingClientRect().bottom;
    const fits = (lines: number) =>
      row.scrollWidth <= row.clientWidth &&
      oneRow() &&
      (ownBar() || (beside() && titleFits(lines)));

    const arrange = () => {
      row.removeAttribute("data-stacked");
      compact(() => false);
      // A closed view has no width; opening it measures again.
      if (!applies() || row.clientWidth === 0 || fits(1)) return;
      compact((button) => button.dataset.variant !== "default");
      if (fits(1)) return;
      compact(() => true);
      if (fits(2)) return;
      row.setAttribute("data-stacked", "");
      compact(() => false);
      if (!oneRow()) compact((button) => button.dataset.variant !== "default");
    };
    let stop: (() => void) | undefined;
    const follow = () => {
      stop?.();
      stop = undefined;
      arrange();
      if (!applies() || typeof ResizeObserver === "undefined") return;
      const resized = new ResizeObserver(arrange);
      resized.observe(row);
      const changed = new MutationObserver(arrange);
      changed.observe(group, { childList: true, subtree: true, characterData: true });
      stop = () => {
        resized.disconnect();
        changed.disconnect();
      };
    };
    follow();
    phone.addEventListener("change", follow);
    return () => {
      stop?.();
      phone.removeEventListener("change", follow);
    };
  });

  return ref;
}
