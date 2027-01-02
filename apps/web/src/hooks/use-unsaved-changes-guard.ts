"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef } from "react";

export const UnsavedChangesContext = createContext({
  register: (_owner: object) => () => {},
  confirm: (): Promise<boolean> => Promise.resolve(false),
  /** Goes there without asking. */
  navigate: null as ((href: string) => void) | null,
});

export const DISCARD_CONFIRMATION_EVENT = "hackos:confirm-discard";

/** #1180. */
function requestDiscardConfirmation(): Promise<boolean> {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent(DISCARD_CONFIRMATION_EVENT, { detail: resolve }));
  });
}

/**
 * In-page category switches fire no `beforeunload`, so they call `confirmDiscard()`.
 *
 * `guardBrowserBack` pushes a sentinel history entry while dirty, once per dirty
 * period (R003). Back pops it without unmounting and it is re-armed before the alert.
 * After a save the spent entry stays, so one extra Back lands on the same URL.
 *
 * Links are intercepted in the capture phase so Next.js `Link` never sees a
 * cancelled click.
 */
export function useUnsavedChangesGuard(
  dirty: boolean,
  { guardBrowserBack = false }: { guardBrowserBack?: boolean } = {},
) {
  const { register, confirm, navigate } = useContext(UnsavedChangesContext);
  const owner = useRef({});
  const armed = useRef(false);
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => {
    if (!dirty) {
      armed.current = false;
      return;
    }
    const unregister = register(owner.current);
    let active = true;
    let leaving = false;
    let decidingBack = false;

    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    function onClickCapture(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element).closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.hasAttribute("download")) return;
      if (anchor.target && anchor.target !== "_self") return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search)
        return;
      event.preventDefault();
      event.stopPropagation();
      void confirmRef.current().then((accepted) => {
        if (!active || !accepted || leaving) return;
        leaving = true;
        window.removeEventListener("beforeunload", onBeforeUnload);
        navigateRef.current?.(url.href);
      });
    }

    function arm() {
      if (armed.current) return;
      armed.current = true;
      window.history.pushState(window.history.state, "", window.location.href);
    }

    function onPopState() {
      if (leaving) return;
      armed.current = false;
      arm();
      if (decidingBack) return;
      decidingBack = true;
      void confirmRef.current().then((accepted) => {
        if (!active || leaving) return;
        decidingBack = false;
        if (accepted) {
          leaving = true;
          window.removeEventListener("beforeunload", onBeforeUnload);
          window.removeEventListener("popstate", onPopState);
          window.history.go(-2);
        }
      });
    }

    if (guardBrowserBack) {
      arm();
      window.addEventListener("popstate", onPopState);
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClickCapture, true);
    return () => {
      active = false;
      unregister();
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClickCapture, true);
    };
  }, [dirty, guardBrowserBack, register]);
}

/** For after deleting what the page shows: asking to keep its changes would keep nothing. */
export function useLeaveDeleted(): (href: string) => void {
  const { navigate } = useContext(UnsavedChangesContext);
  const router = useRouter();
  return navigate ?? router.push;
}

export async function confirmDiscardUnsavedChanges(dirty: boolean) {
  if (!dirty) return true;
  return requestDiscardConfirmation();
}
