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

  // These panels are flex containers, where a portaled overlay would become a flex
  // item. Their child layer stays inside the modal scope and outside the scroller.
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
 * Portal target for a popover whose trigger is inside an overlay. Body is outside
 * the dialog's scroll lock, so lists there do not scroll; inline rendering is
 * clipped by the modal body. The panel's portal layer avoids both. It must not be
 * used as a collision boundary, which squeezes the list into a short dialog
 * (docs/design-web.md § Lists that open).
 */
export function useDialogPortal() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const container = getOverlayContainer(anchor);

  return {
    ref: setAnchor,
    portalProps: { container: container ?? undefined },
  };
}
