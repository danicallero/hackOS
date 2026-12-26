"use client";

import { type RefObject, useEffect, useRef } from "react";
import { focusablesIn, focusListSearch, inOverlay, recoverLostFocus } from "@/lib/focus-recovery";

interface FocusedRow {
  id: string;
  index: number;
  control: HTMLElement;
  /** Counted from the end: the actions of a row are its last controls, however many it has. */
  fromEnd: number;
}

/** A list that puts headings or other rows between its own marks these with `data-row`. */
function rowsIn(list: Element): Element[] {
  const marked = list.querySelectorAll(":scope > [data-row]");
  return [...(marked.length > 0 ? marked : list.children)];
}

/** The row of a `[data-rows]` list that holds the element. */
function rowOf(frame: HTMLElement, target: Element) {
  const list = target.closest("[data-rows]");
  if (!list || !frame.contains(list)) return null;
  const rows = rowsIn(list);
  const index = rows.findIndex((row) => row.contains(target));
  return index < 0 ? null : { index, row: rows[index] };
}

/**
 * H55: when the focused row leaves the list, the focus passes to the row that takes its place, or
 * to the way out of an empty list.
 */
export function useRowFocusRecovery(
  frameRef: RefObject<HTMLElement | null>,
  ids: readonly string[],
  settled: boolean,
) {
  const last = useRef<FocusedRow | null>(null);
  const idsRef = useRef(ids);
  idsRef.current = ids;

  useEffect(() => {
    const track = (event: Event) => {
      const { target } = event;
      if (inOverlay(target)) return;
      const frame = frameRef.current;
      const found = frame && target instanceof HTMLElement ? rowOf(frame, target) : null;
      const id = found && idsRef.current[found.index];
      if (!found || id === undefined || id === null) {
        last.current = null;
        return;
      }
      // A press inside the row that focuses nothing leaves the remembered control alone.
      if (event.type === "pointerdown") {
        if (last.current?.id !== id) last.current = null;
        return;
      }
      const controls = focusablesIn(found.row);
      const control = target as HTMLElement;
      last.current = {
        id,
        index: found.index,
        control,
        fromEnd: controls.length - controls.indexOf(control),
      };
    };
    document.addEventListener("focusin", track);
    document.addEventListener("pointerdown", track);
    return () => {
      document.removeEventListener("focusin", track);
      document.removeEventListener("pointerdown", track);
    };
  }, [frameRef]);

  const key = ids.join("\u0000");
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the rows change.
  useEffect(() => {
    const previous = last.current;
    const frame = frameRef.current;
    if (!settled || !previous || !frame) return;
    const at = idsRef.current.indexOf(previous.id);
    if (at >= 0 && previous.control.isConnected) {
      previous.index = at;
      return;
    }
    return recoverLostFocus(() => {
      const index = Math.min(at >= 0 ? at : previous.index, idsRef.current.length - 1);
      const list = frame.querySelector("[data-rows]");
      const row = index < 0 || !list ? null : rowsIn(list)[index];
      const controls = focusablesIn(row ?? frame);
      const target = (row && controls[controls.length - previous.fromEnd]) || controls[0];
      if (target) target.focus();
      else focusListSearch(frame);
    });
  }, [key, settled, frameRef]);
}
