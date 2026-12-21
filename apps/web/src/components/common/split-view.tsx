"use client";

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const DEFAULT_WIDTH = 360;
const MIN_WIDTH = 320;
const MAX_WIDTH = 400;
const KEY_STEP = 8;

function clampWidth(width: number) {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)));
}

// Storage can be unavailable (private modes, embedded views); the default width applies.
function readWidth(storageKey: string) {
  let stored = Number.NaN;
  try {
    stored = Number(window.localStorage.getItem(storageKey));
  } catch {}
  return Number.isFinite(stored) && stored > 0 ? clampWidth(stored) : DEFAULT_WIDTH;
}

function storeWidth(storageKey: string, width: number) {
  try {
    window.localStorage.setItem(storageKey, String(width));
  } catch {}
}

function typing(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.closest("input, textarea, select, [role=combobox], [role=dialog], [role=menu]") !== null
  );
}

/**
 * Which item a T3 inbox shows (docs/ui-standard.md §1). Desktop always shows
 * one: the requested item while it is in the list, else the first. Phones
 * show the list until an item is picked.
 */
export function resolveSplitSelection<K>(
  keys: readonly K[],
  requested: K | null,
  autoSelect: boolean,
): K | null {
  if (requested !== null && keys.includes(requested)) return requested;
  return autoSelect ? (keys[0] ?? null) : null;
}

/**
 * T3 Inbox: a list (360 px, resizable 320–400) beside the selected item's
 * detail. J/K move the selection, Esc goes back to the list on phones. An
 * empty list takes the whole width and there is no detail pane.
 */
export function SplitView<T>({
  label,
  items,
  getKey,
  renderItem,
  renderDetail,
  selectedKey,
  onSelectedKeyChange,
  toolbar,
  ruled = true,
  empty,
  storageKey,
}: {
  /** Names the list for assistive tech. */
  label: string;
  items: readonly T[];
  getKey: (item: T) => string;
  /** One row's content; the row itself is the button. */
  renderItem: (item: T, selected: boolean) => ReactNode;
  renderDetail: (item: T) => ReactNode;
  /** Controlled selection, typically `?item=` in the URL. */
  selectedKey: string | null;
  onSelectedKeyChange: (key: string | null) => void;
  /** Search and filters over the list column. */
  toolbar?: ReactNode;
  /** A rule above the split; off under a view navigation that already draws one. */
  ruled?: boolean;
  /** Shown instead of the list (and the detail) when `items` is empty. */
  empty: ReactNode;
  /** Remembers the list width per inbox. */
  storageKey: string;
}) {
  const { t } = useLocale();
  const isMobile = useIsMobile();
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const listRef = useRef<HTMLUListElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const keys = items.map(getKey);
  const selected = resolveSplitSelection(keys, selectedKey, !isMobile);
  const selectedItem = selected === null ? null : items[keys.indexOf(selected)];

  useEffect(() => setWidth(readWidth(storageKey)), [storageKey]);

  // H55: the item shown on arrival is the one being read, so the caller has to
  // know it: `useHeldList` keeps it, and a newer item cannot take its place.
  useEffect(() => {
    if (selected !== null && selected !== selectedKey) onSelectedKeyChange(selected);
  }, [selected, selectedKey, onSelectedKeyChange]);

  const keysRef = useRef(keys);
  keysRef.current = keys;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const select = useCallback(
    (key: string | null, focus = false) => {
      if (key === selectedRef.current) return;
      onSelectedKeyChange(key);
      if (focus && key !== null)
        requestAnimationFrame(() =>
          [...(listRef.current?.querySelectorAll<HTMLElement>("[data-split-key]") ?? [])]
            .find((row) => row.dataset.splitKey === key)
            ?.focus({ preventScroll: false }),
        );
    },
    [onSelectedKeyChange],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return;
      const current = keysRef.current;
      if (event.key === "Escape" && isMobile && selectedRef.current !== null) {
        event.preventDefault();
        select(null);
        return;
      }
      if (event.key !== "j" && event.key !== "k") return;
      if (current.length === 0) return;
      event.preventDefault();
      const at = selectedRef.current === null ? -1 : current.indexOf(selectedRef.current);
      const next =
        event.key === "j"
          ? Math.min(current.length - 1, at + 1)
          : Math.max(0, at === -1 ? 0 : at - 1);
      select(current[next] ?? null, true);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMobile, select]);

  function resizeBy(delta: number) {
    setWidth((value) => {
      const next = clampWidth(value + delta);
      storeWidth(storageKey, next);
      return next;
    });
  }

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) =>
      setWidth(clampWidth(startWidth + moveEvent.clientX - startX));
    const end = (endEvent: PointerEvent) => {
      const next = clampWidth(startWidth + endEvent.clientX - startX);
      storeWidth(storageKey, next);
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  }

  if (items.length === 0)
    return (
      <div
        data-slot="split-view"
        className={cn("min-w-0", ruled && "border-t")}
        style={{ "--split-list-width": `${width}px` } as React.CSSProperties}
      >
        {toolbar && <div className="pb-3 md:w-(--split-list-width) md:py-3 md:pr-4">{toolbar}</div>}
        {empty}
      </div>
    );

  const showList = !isMobile || selectedItem === null;
  const showDetail = selectedItem !== null && selectedItem !== undefined;

  return (
    <div
      data-slot="split-view"
      className={cn("flex min-w-0 items-start", ruled && "border-t")}
      style={{ "--split-list-width": `${width}px` } as React.CSSProperties}
    >
      {showList && (
        <div className="min-w-0 max-md:w-full md:sticky md:top-0 md:w-(--split-list-width) md:shrink-0">
          {toolbar && <div className="pb-3 md:py-3 md:pr-4">{toolbar}</div>}
          <ul
            ref={listRef}
            aria-label={label}
            className="divide-border/60 divide-y md:max-h-[calc(100dvh-14rem)] md:overflow-y-auto md:overscroll-contain"
          >
            {items.map((item) => {
              const key = getKey(item);
              const active = key === selected;
              return (
                <li key={key} className="min-w-0">
                  <PlainButton
                    type="button"
                    data-split-key={key}
                    aria-current={active ? "true" : undefined}
                    onClick={() => select(key)}
                    className={cn(
                      "relative block min-h-16 w-full min-w-0 px-3 py-2.5 text-left outline-none",
                      "hover:bg-muted/50 focus-visible:ring-ring focus-visible:ring-2 focus-visible:ring-inset",
                      active &&
                        "bg-muted/60 before:bg-foreground before:absolute before:inset-y-0 before:left-0 before:w-[3px]",
                    )}
                  >
                    {renderItem(item, active)}
                  </PlainButton>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {!isMobile && showDetail && (
        // biome-ignore lint/a11y/useSemanticElements: a resizable splitter has no native element
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("splitViewResize")}
          aria-valuemin={MIN_WIDTH}
          aria-valuemax={MAX_WIDTH}
          aria-valuenow={width}
          tabIndex={0}
          onPointerDown={startDrag}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") resizeBy(-KEY_STEP);
            if (event.key === "ArrowRight") resizeBy(KEY_STEP);
          }}
          className="group sticky top-0 flex h-[calc(100dvh-14rem)] w-3 shrink-0 cursor-col-resize justify-center outline-none"
        >
          <span className="bg-border group-hover:bg-foreground/40 group-focus-visible:bg-ring h-full w-px" />
        </div>
      )}
      {showDetail && (
        <div ref={detailRef} className="min-w-0 flex-1 py-4 md:pl-5">
          {isMobile && (
            <IconButton
              label={t("splitViewBack")}
              variant="ghost"
              className="-ml-2 mb-2"
              onClick={() => select(null)}
            >
              <ArrowLeftIcon aria-hidden="true" />
            </IconButton>
          )}
          {renderDetail(selectedItem)}
        </div>
      )}
    </div>
  );
}
