const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
const FOCUSABLE =
  "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)";

export const inOverlay = (target: EventTarget | null) =>
  target instanceof Element && target.closest(OVERLAY) !== null;

export const focusablesIn = (root: Element) =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.tabIndex >= 0);

const focusIsLost = () =>
  document.activeElement === null || document.activeElement === document.body;

/**
 * Runs `recover` if what had the focus has left the page. A dialog that is still closing gives its
 * focus back first, so it is waited for. Returns a way to stop waiting.
 */
export function recoverLostFocus(recover: () => void): () => void {
  if (focusIsLost()) {
    recover();
    return () => {};
  }
  if (!inOverlay(document.activeElement)) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (inOverlay(document.activeElement)) return;
      observer.disconnect();
      if (focusIsLost()) recover();
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    clearTimeout(timer);
    observer.disconnect();
  };
}

/** The search of the toolbar that goes with a list. */
export function focusListSearch(list: Element | null) {
  for (let scope = list; scope; scope = scope.parentElement) {
    const search = scope.querySelector<HTMLElement>(
      '[data-slot="list-toolbar"] input[type="search"]',
    );
    if (search) return search.focus();
  }
}
