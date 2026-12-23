"use client";

import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { IconButton } from "@/components/ui/icon-button";
import { useIsMobile } from "@/hooks/use-mobile";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const DEFAULT_WIDTH = 360;
const MIN_WIDTH = 320;
const MAX_WIDTH = 400;
const KEY_STEP = 8;
const NARROW = 768;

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
 * docs/ui-standard.md §1, T3: desktop always shows an item, phones show the list until one is
 * picked.
 */
export function resolveSplitSelection<K>(
  keys: readonly K[],
  requested: K | null,
  autoSelect: boolean,
): K | null {
  if (requested !== null && keys.includes(requested)) return requested;
  return autoSelect ? (keys[0] ?? null) : null;
}

/** The content of a row in `renderItem`. */
export function SplitViewItem({
  title,
  status,
  meta,
  time,
}: {
  title: ReactNode;
  status?: ReactNode;
  meta?: ReactNode;
  time?: ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 type-label wrap-anywhere">{title}</span>
        {status}
      </span>
      {meta && <span className="type-meta wrap-anywhere">{meta}</span>}
      {time && <span className="type-meta tabular-nums">{time}</span>}
    </span>
  );
}

/** The top of what `renderDetail` returns. */
export function SplitViewHeader({
  title,
  facts,
  actions,
  headingLevel = 2,
}: {
  title: ReactNode;
  /** A `KeyFacts`. */
  facts?: ReactNode;
  actions?: ReactNode;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <Heading
          data-split-title=""
          tabIndex={-1}
          className="type-section-title wrap-anywhere outline-none"
        >
          {title}
        </Heading>
        {facts}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/**
 * docs/ui-standard.md §1, T3: J/K move the selection, Esc returns to the list on phones. The list
 * and the item replace each other there, so the focus follows to the title or back to the row.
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
  label: string;
  items: readonly T[];
  getKey: (item: T) => string;
  /** The row itself is the button. */
  renderItem: (item: T, selected: boolean) => ReactNode;
  renderDetail: (item: T) => ReactNode;
  /** Kept in the URL by `useSplitItem`. */
  selectedKey: string | null;
  onSelectedKeyChange: (key: string | null) => void;
  toolbar?: ReactNode;
  /** Off under a view navigation that already draws one. */
  ruled?: boolean;
  empty: ReactNode;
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
    // `useIsMobile` answers "desktop" on the first render, and a phone starts on the list (H55).
    if (window.innerWidth < NARROW) {
      // The list is showing, so an address that names an item no longer listed is stale.
      if (isMobile && keys.length > 0 && selected === null && selectedKey !== null)
        onSelectedKeyChange(null);
      return;
    }
    if (selected !== null && selected !== selectedKey) onSelectedKeyChange(selected);
  }, [selected, selectedKey, onSelectedKeyChange, isMobile, keys.length]);

  const keysRef = useRef(keys);
  keysRef.current = keys;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const shown = useRef<{ isMobile: boolean; selected: string | null } | null>(null);
  useLayoutEffect(() => {
    const previous = shown.current;
    shown.current = { isMobile, selected };
    if (!isMobile || !previous?.isMobile || previous.selected === selected) return;
    if (selected !== null) {
      const detail = detailRef.current;
      (detail?.querySelector<HTMLElement>("[data-split-title]") ?? detail)?.focus();
      return;
    }
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-split-key]") ?? [])];
    (rows.find((row) => row.dataset.splitKey === previous.selected) ?? rows[0])?.focus();
  }, [isMobile, selected]);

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
        className={cn("min-w-0", ruled && (toolbar ? "md:border-t" : "border-t"))}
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
      className={cn("flex min-w-0 items-start", ruled && (toolbar ? "md:border-t" : "border-t"))}
      style={{ "--split-list-width": `${width}px` } as React.CSSProperties}
    >
      {showList && (
        <div className="min-w-0 max-md:w-full md:sticky md:top-0 md:w-(--split-list-width) md:shrink-0">
          {toolbar && <div className="pb-3 md:py-3 md:pr-4">{toolbar}</div>}
          <ul
            ref={listRef}
            aria-label={label}
            className="relative divide-border/60 divide-y md:max-h-[calc(100dvh-14rem)] md:overflow-y-auto md:overscroll-contain"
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
        <div ref={detailRef} tabIndex={-1} className="min-w-0 flex-1 py-4 outline-none md:pl-5">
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
