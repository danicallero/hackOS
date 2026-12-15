"use client";

import {
  createContext,
  type ForwardedRef,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

const OVERLAY_CONTAINER_SELECTOR =
  '[data-slot="popover-content"], [data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-slot="alert-dialog-content"], [data-slot="dialog-content"], [data-slot="sheet-content"]';

function getOverlayContainer(anchor: HTMLElement | null) {
  const overlay = anchor?.closest<HTMLElement>(OVERLAY_CONTAINER_SELECTOR);
  if (!overlay) return null;

  // Dialog, sheet and confirmation panels are flex containers. A portaled overlay
  // rendered directly in them would become another flex item, so use their dedicated
  // child layer instead. It stays inside Radix's active modal scope while
  // remaining outside the panel's scrolling content.
  if (
    overlay.dataset.slot === "dialog-content" ||
    overlay.dataset.slot === "sheet-content" ||
    overlay.dataset.slot === "alert-dialog-content"
  ) {
    return (
      overlay.querySelector<HTMLElement>(
        ':scope > [data-slot="alert-dialog-portal-container"], :scope > [data-slot="dialog-portal-container"], :scope > [data-slot="sheet-portal-container"]',
      ) ?? overlay
    );
  }

  return overlay;
}

interface OverlayPortalContextValue {
  anchor: HTMLElement | null;
  container: HTMLElement | null;
  registerAnchor: (node: HTMLElement | null) => void;
}

export const OverlayPortalContext = createContext<OverlayPortalContextValue | null>(null);

export function useOverlayPortalState(): OverlayPortalContextValue {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const registerAnchor = useCallback((node: HTMLElement | null) => {
    setAnchor((current) => (current === node ? current : node));
  }, []);
  const container = getOverlayContainer(anchor);

  return useMemo(
    () => ({ anchor, container, registerAnchor }),
    [anchor, container, registerAnchor],
  );
}

export function useOverlayPortalContext() {
  return useContext(OverlayPortalContext);
}

export function assignRef<T>(ref: ForwardedRef<T>, value: T | null) {
  if (typeof ref === "function") {
    ref(value);
  } else if (ref) {
    ref.current = value;
  }
}

/**
 * Where a Radix popover should be portaled when its trigger lives inside an
 * overlay such as a <Modal>/<Dialog>/<SidePanelEditor>, AlertModal, popover,
 * menu, or select.
 *
 * Body (the default) is outside the dialog's scroll-lock (react-remove-scroll),
 * so the option list silently refuses to scroll. Rendering inline instead keeps
 * it inside the lock, but the modal body's `overflow-y-auto` then clips the
 * list. The panel's portal layer is inside the lock and outside that scroller.
 * The panel only decides focus and scroll scope, never the list's size: a
 * transformed panel is the containing block of that layer, so using it as a
 * collision boundary squeezes the list into a short dialog (docs/DESIGN.md §9).
 *
 * Attach `ref` to any element inside the overlay and spread `portalProps` onto
 * the `Popover.Portal`. Outside an overlay the container is
 * undefined and the popover portals to the body as usual.
 */
export function useDialogPortal() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const container = getOverlayContainer(anchor);

  return {
    ref: setAnchor,
    portalProps: { container: container ?? undefined },
  };
}
