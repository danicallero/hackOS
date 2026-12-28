"use client";

import { useSyncExternalStore } from "react";
import type { MessageKey } from "./i18n";
import type { SaveState } from "./save-state";

/** #1182, docs/design/web.md § Keyboard shortcuts: no entry may replace a browser or screen-reader command. */
interface Shortcut {
  key: string;
  mod: boolean;
  label: MessageKey;
  allowInEditable: boolean;
}

export const SHORTCUTS = {
  commandPalette: { key: "k", mod: true, label: "quickSearch", allowInEditable: true },
  save: { key: "s", mod: true, label: "saveChanges", allowInEditable: true },
  focusSearch: { key: "/", mod: false, label: "searchList", allowInEditable: false },
  // Handled by the Toaster (ui/sileo.tsx).
  undo: { key: "z", mod: true, label: "undo", allowInEditable: false },
  // Handled by SidebarProvider (ui/sidebar.tsx), which matches this entry.
  toggleSidebar: { key: "b", mod: true, label: "toggleSidebar", allowInEditable: true },
} as const satisfies Record<string, Shortcut>;

export type ShortcutId = keyof typeof SHORTCUTS;

export const HINTED_SHORTCUTS: readonly ShortcutId[] = ["save", "focusSearch", "toggleSidebar"];

export const SEARCH_SHORTCUT_ATTR = "data-shortcut-search";
export const SAVE_SHORTCUT_ATTR = "data-shortcut-save";

type KeyEventLike = Pick<
  KeyboardEvent,
  "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "isComposing"
>;

export function isApplePlatform(nav: { platform?: string; userAgent?: string } | undefined) {
  if (!nav) return false;
  return /Mac|iPhone|iPad|iPod/i.test(nav.platform || nav.userAgent || "");
}

export function matchesShortcut(event: KeyEventLike, shortcut: Shortcut, apple: boolean): boolean {
  if (event.isComposing || event.altKey) return false;
  if (shortcut.mod) {
    const primary = apple ? event.metaKey : event.ctrlKey;
    const other = apple ? event.ctrlKey : event.metaKey;
    if (!primary || other) return false;
  } else if (event.metaKey || event.ctrlKey) {
    return false;
  }
  const key = event.key.toLowerCase();
  // Shift is part of typing `/` on many layouts (es/gl: ⇧7), but turns a
  // letter shortcut into a different command (⌘⇧S).
  if (/^[a-z]$/.test(key) && event.shiftKey) return false;
  return key === shortcut.key;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  const element = target as HTMLElement;
  if (element.isContentEditable) return true;
  if (element.closest('[contenteditable=""],[contenteditable="true"]')) return true;
  const tag = element.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (element as HTMLInputElement).type;
    return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes(
      type,
    );
  }
  const role = element.getAttribute("role");
  return role === "textbox" || role === "searchbox" || role === "combobox";
}

export function shouldHandleShortcut(
  event: KeyEventLike & Pick<KeyboardEvent, "target" | "defaultPrevented" | "repeat">,
  shortcut: Shortcut,
  apple: boolean,
): boolean {
  if (event.defaultPrevented || event.repeat) return false;
  if (!matchesShortcut(event, shortcut, apple)) return false;
  return shortcut.allowInEditable || !isEditableTarget(event.target);
}

export function formatShortcut(shortcut: Shortcut, apple: boolean): string {
  const key = shortcut.key.toUpperCase();
  if (!shortcut.mod) return key;
  return apple ? `⌘${key}` : `Ctrl+${key}`;
}

export function ariaKeyShortcuts(shortcut: Shortcut, apple: boolean): string {
  const key = shortcut.key.toUpperCase();
  if (!shortcut.mod) return shortcut.key;
  return `${apple ? "Meta" : "Control"}+${key}`;
}

const noopSubscribe = () => () => {};

// Module state so the user menu can open the palette without a provider.
let paletteOpen = false;
const paletteListeners = new Set<() => void>();

export function setCommandPaletteOpen(next: boolean) {
  if (paletteOpen === next) return;
  paletteOpen = next;
  for (const listener of paletteListeners) listener();
}

export function toggleCommandPalette() {
  setCommandPaletteOpen(!paletteOpen);
}

function subscribePalette(listener: () => void) {
  paletteListeners.add(listener);
  return () => {
    paletteListeners.delete(listener);
  };
}

export function useCommandPaletteOpen(): boolean {
  return useSyncExternalStore(
    subscribePalette,
    () => paletteOpen,
    () => false,
  );
}

/** The server renders the non-Apple form. */
export function useIsApplePlatform(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => isApplePlatform(navigator),
    () => false,
  );
}

const SAVE_SELECTOR = `button[${SAVE_SHORTCUT_ATTR}]`;
const DIRTY_STATES: readonly SaveState[] = ["unsaved", "error"];

function activeLayer(doc: Document): ParentNode {
  const dialogs = doc.querySelectorAll(
    '[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"]',
  );
  return dialogs[dialogs.length - 1] ?? doc;
}

function saveButtonFor(form: HTMLFormElement, doc: Document): HTMLButtonElement | null {
  const inside = form.querySelector<HTMLButtonElement>(SAVE_SELECTOR);
  if (inside) return inside;
  const buttons = doc.querySelectorAll<HTMLButtonElement>(SAVE_SELECTOR);
  return [...buttons].find((button) => button.form === form) ?? null;
}

interface SaveTarget {
  form: HTMLFormElement;
  button: HTMLButtonElement;
}

/** An ambiguous page resolves to null so ⌘S does nothing. */
function findSaveTarget(doc: Document): SaveTarget | null {
  const active = doc.activeElement as (HTMLElement & { form?: HTMLFormElement | null }) | null;
  const focusedForm = active?.form ?? active?.closest?.("form") ?? null;
  if (focusedForm) {
    const button = saveButtonFor(focusedForm, doc);
    return button ? { form: focusedForm, button } : null;
  }
  const dirty = Array.from(activeLayer(doc).querySelectorAll<HTMLButtonElement>(SAVE_SELECTOR))
    .filter((button) => isDirty(button) && button.form)
    .map((button) => ({ form: button.form as HTMLFormElement, button }));
  return dirty.length === 1 ? dirty[0] : null;
}

function isDirty(button: HTMLButtonElement): boolean {
  return DIRTY_STATES.includes(button.getAttribute(SAVE_SHORTCUT_ATTR) as SaveState);
}

/**
 * Uses the form's own submit path to keep validation and the unsaved-change guard. A focused
 * editor claims ⌘S even when clean, so the browser's "Save page" dialog never opens over it.
 */
export function triggerShortcutSave(doc: Document): boolean {
  const target = findSaveTarget(doc);
  if (!target) return false;
  if (!target.button.disabled && isDirty(target.button)) {
    target.form.requestSubmit(target.button);
  }
  return true;
}

export function focusListSearch(doc: Document): boolean {
  const input = Array.from(
    activeLayer(doc).querySelectorAll<HTMLInputElement>(`input[${SEARCH_SHORTCUT_ATTR}]`),
  ).find((candidate) => !candidate.disabled && !candidate.closest("[hidden],[inert]"));
  if (!input) return false;
  input.focus();
  input.select();
  return true;
}
