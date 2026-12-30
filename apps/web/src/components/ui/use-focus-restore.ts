"use client";

import { useRef } from "react";
import { MAIN_CONTENT_ID } from "@/lib/main-content";

const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]';

function neighbourRows(opener: HTMLElement | null) {
  const row = opener?.closest("li, tr");
  return [row?.nextElementSibling, row?.previousElementSibling].flatMap(
    (next) => next?.querySelector<HTMLElement>(FOCUSABLE) ?? [],
  );
}

function firstPresent(candidates: HTMLElement[]) {
  return (
    candidates.find((node) => node.isConnected && !node.matches(":disabled")) ??
    document.getElementById(MAIN_CONTENT_ID)
  );
}

/**
 * The record an overlay deleted often leaves the page on the reload that follows, taking the
 * focused button with it. Until focus moves on, its place goes to the next candidate.
 */
function focusUntilMoved(candidates: HTMLElement[]) {
  const focus = () => {
    const target = firstPresent(candidates);
    target?.focus({ preventScroll: true });
    return target;
  };
  let target = focus();
  if (!target) return false;
  const observer = new MutationObserver(() => {
    const active = document.activeElement;
    if (active === target) return;
    if (active === document.body && !target?.isConnected) target = focus();
    else observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return true;
}

/** H13/H21: controlled editors often open without a Radix Trigger. */
export function useFocusRestore({
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  onOpenAutoFocus?: (event: Event) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const candidates = useRef<HTMLElement[]>([]);
  const surface = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus(event: Event) {
      const active = document.activeElement;
      const opener = active instanceof HTMLElement && active !== document.body ? active : null;
      // Menu items disappear on selection; their owning menu button survives.
      const menu = opener?.closest('[role="menu"]');
      const menuTrigger = menu?.id
        ? [...document.querySelectorAll<HTMLElement>("[aria-controls]")].find(
            (node) => node.getAttribute("aria-controls") === menu.id,
          )
        : null;
      const sibling = [...(opener?.parentElement?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].find(
        (node) => node !== opener,
      );
      candidates.current = [
        opener,
        menuTrigger ?? sibling,
        ...neighbourRows(menuTrigger ?? opener),
      ].filter((node) => node != null);
      surface.current = event.target instanceof HTMLElement ? event.target : null;
      onOpenAutoFocus?.(event);
      if (event.defaultPrevented) return;
      // The language of a text sits before its field, and a person opens the form to write.
      const first = surface.current?.querySelector<HTMLElement>(
        "[data-writing-language], input, textarea, [role=combobox]",
      );
      if (!first?.matches("[data-writing-language]")) return;
      const field = surface.current?.querySelector<HTMLElement>("input, textarea");
      if (!field) return;
      event.preventDefault();
      field.focus();
    },
    onCloseAutoFocus(event: Event) {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented) return;
      // A non-modal overlay may have closed because focus moved outside it.
      // Keep that deliberate destination rather than pulling focus back.
      const active = document.activeElement;
      if (active !== document.body && !surface.current?.contains(active)) return;
      if (focusUntilMoved(candidates.current)) event.preventDefault();
    },
  };
}
