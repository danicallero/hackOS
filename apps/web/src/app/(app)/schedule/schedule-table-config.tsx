"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ColumnsIcon } from "@phosphor-icons/react/dist/csr/Columns";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { PlainButton } from "@/components/common/plain-button";
import { SortableArea } from "@/components/common/sortable-area";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TableHead } from "@/components/ui/table";
import { HoverHint } from "@/components/ui/tooltip";
import { apiErrorText } from "@/lib/api-error-text";
import { useEventZoneHint } from "@/lib/event-time";
import { type MessageKey, useLocale } from "@/lib/i18n";
import { uiPrefsApi } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

// H59

export type ColumnId =
  | "status"
  | "starts"
  | "ends"
  | "duration"
  | "type"
  | "audience"
  | "scannable"
  | "liveActivity"
  | "publishAt"
  | "location"
  | "item"
  | "owners"
  | "notes";

export const COLUMN_LABEL_KEYS: Record<ColumnId, MessageKey> = {
  status: "statusColumn",
  starts: "colStarts",
  ends: "endsLabel",
  duration: "colDuration",
  type: "scheduleKindColumn",
  audience: "scheduleAudienceColumn",
  scannable: "scheduleScannableColumn",
  liveActivity: "scheduleLiveActivityColumn",
  publishAt: "schedulePublishDateColumn",
  location: "locationLabel",
  item: "colItem",
  owners: "ownersLabel",
  notes: "notesLabel",
};

const DEFAULT_COLUMN_WIDTHS: Record<ColumnId, number> = {
  starts: 88,
  ends: 80,
  duration: 96,
  type: 168,
  audience: 150,
  scannable: 112,
  liveActivity: 180,
  publishAt: 156,
  location: 140,
  item: 320,
  owners: 180,
  notes: 220,
  status: 110,
};

/** Headers that must never truncate, whatever width was saved. */
const COLUMN_FLOOR_WIDTHS: Partial<Record<ColumnId, number>> = {
  starts: 88,
  ends: 80,
  duration: 96,
  type: 168,
  scannable: 112,
  liveActivity: 180,
};

const MIN_COLUMN_WIDTH = 56;
const MAX_COLUMN_WIDTH = 480;

export const DEFAULT_COLUMN_ORDER: ColumnId[] = [
  "starts",
  "ends",
  "item",
  "location",
  "type",
  "audience",
  "status",
  "publishAt",
  "owners",
  "duration",
  "scannable",
  "liveActivity",
  "notes",
];

/** H59 */
const DEFAULT_HIDDEN_COLUMNS: ColumnId[] = ["duration", "scannable", "liveActivity", "notes"];

export const REQUIRED_COLUMNS: ColumnId[] = ["item"];

/** H59: not configurable, but still part of arrow-key navigation. */
export const SELECT_COLUMN = "__select__";
export const ACTIONS_COLUMN = "__actions__";
const KEYBOARD_COLUMNS: ColumnId[] = [
  "status",
  "starts",
  "ends",
  "type",
  "audience",
  "scannable",
  "publishAt",
  "location",
  "owners",
  "notes",
];

export interface TableConfig {
  order: ColumnId[];
  hidden: ColumnId[];
  widths: Record<ColumnId, number>;
}

const DEFAULT_TABLE_CONFIG: TableConfig = {
  order: DEFAULT_COLUMN_ORDER,
  hidden: DEFAULT_HIDDEN_COLUMNS,
  widths: DEFAULT_COLUMN_WIDTHS,
};
const STORAGE_KEY = "hackos:scheduleTable:v4";

function isColumnId(value: unknown): value is ColumnId {
  return typeof value === "string" && value in COLUMN_LABEL_KEYS;
}

export function isKeyboardColumn(id: ColumnId): boolean {
  return KEYBOARD_COLUMNS.includes(id);
}

function clampWidth(width: number): number {
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, Math.round(width)));
}

function sanitizeWidths(raw: unknown): Record<ColumnId, number> {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const widths = { ...DEFAULT_COLUMN_WIDTHS };
  for (const id of DEFAULT_COLUMN_ORDER) {
    const value = obj[id];
    if (typeof value === "number" && Number.isFinite(value)) {
      // Widths saved earlier can be too narrow for the header label.
      widths[id] = Math.max(clampWidth(value), COLUMN_FLOOR_WIDTHS[id] ?? 0);
    }
  }
  return widths;
}

export function sanitizeTableConfig(raw: unknown): TableConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { order?: unknown; hidden?: unknown; widths?: unknown };
  const order = Array.isArray(obj.order) ? obj.order.filter(isColumnId) : [];
  const hidden = Array.isArray(obj.hidden)
    ? obj.hidden.filter((id): id is ColumnId => isColumnId(id) && !REQUIRED_COLUMNS.includes(id))
    : [];
  const merged = [...order, ...DEFAULT_COLUMN_ORDER.filter((id) => !order.includes(id))];
  if (merged.length !== DEFAULT_COLUMN_ORDER.length) return null;
  return { order: merged, hidden, widths: sanitizeWidths(obj.widths) };
}

function loadLocalTableConfig(): TableConfig | null {
  try {
    return sanitizeTableConfig(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return null;
  }
}

export function useScheduleTableConfig(): [TableConfig, (next: TableConfig) => void] {
  const { t } = useLocale();
  const [config, setConfigState] = useState<TableConfig>(
    () => loadLocalTableConfig() ?? DEFAULT_TABLE_CONFIG,
  );

  const reportLoadFailure = useEffectEvent((err: unknown) => {
    toast.error(apiErrorText(err, t, t("couldNotLoadPreferences")), t("columnsLabel"));
  });

  useEffect(() => {
    uiPrefsApi
      .get()
      .then((prefs) => {
        const remote = sanitizeTableConfig(prefs.scheduleTable);
        if (remote) {
          setConfigState(remote);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(remote));
          } catch {
            // localStorage throws in private browsing or over quota; the account copy still
            // applies.
          }
        }
      })
      .catch(reportLoadFailure);
  }, []);

  const setConfig = useCallback(
    (next: TableConfig) => {
      setConfigState(next);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // localStorage throws in private browsing or over quota.
      }
      uiPrefsApi.set("scheduleTable", next).catch((err) => {
        toast.error(apiErrorText(err, t, t("couldNotSavePreference")), t("columnsLabel"));
      });
    },
    [t],
  );

  return [config, setConfig];
}

export function ColumnConfigPopover({
  config,
  onChange,
}: {
  config: TableConfig;
  onChange: (next: TableConfig) => void;
}) {
  const { t } = useLocale();

  function toggle(id: ColumnId, visible: boolean) {
    const hidden = visible ? config.hidden.filter((h) => h !== id) : [...config.hidden, id];
    onChange({ ...config, hidden });
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = config.order.indexOf(active.id as ColumnId);
    const newIndex = config.order.indexOf(over.id as ColumnId);
    if (oldIndex === -1 || newIndex === -1) return;
    onChange({ ...config, order: arrayMove(config.order, oldIndex, newIndex) });
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <IconButton variant="outline" label={t("columnsLabel")}>
          <ColumnsIcon aria-hidden="true" />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={t("columnsLabel")} className="w-64 space-y-1">
        <SortableArea onDragEnd={onDragEnd}>
          <SortableContext items={config.order} strategy={verticalListSortingStrategy}>
            {config.order.map((id) => {
              const required = REQUIRED_COLUMNS.includes(id);
              const visible = required || !config.hidden.includes(id);
              return (
                <SortableItem key={id} id={id}>
                  {(drag) => (
                    <div className="flex items-center gap-(--space-related) rounded-control px-1 py-1">
                      <DragHandle
                        attributes={drag.attributes}
                        listeners={drag.listeners}
                        label={t("reorderColumnAria")}
                      />
                      <Checkbox
                        id={`col-${id}`}
                        checked={visible}
                        disabled={required}
                        onCheckedChange={(checked) => toggle(id, checked === true)}
                      />
                      <label htmlFor={`col-${id}`} className="flex-1 text-sm">
                        {t(COLUMN_LABEL_KEYS[id])}
                      </label>
                    </div>
                  )}
                </SortableItem>
              );
            })}
          </SortableContext>
        </SortableArea>
      </PopoverContent>
    </Popover>
  );
}

/**
 * H59: persisted once on pointerup, computed from the drag's start so it cannot read stale
 * parent state.
 */
export function ResizableHead({
  id,
  width,
  onResize,
  onResizeEnd,
  children,
}: {
  id: ColumnId;
  width: number;
  onResize: (id: ColumnId, width: number) => void;
  onResizeEnd: (id: ColumnId, width: number) => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    const start = { x: e.clientX, width };
    function onMove(ev: PointerEvent) {
      onResize(id, clampWidth(start.width + (ev.clientX - start.x)));
    }
    function onUp(ev: PointerEvent) {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      onResizeEnd(id, clampWidth(start.width + (ev.clientX - start.x)));
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  // The pointer drag has no keyboard equivalent.
  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onResizeEnd(id, clampWidth(width - 16));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onResizeEnd(id, clampWidth(width + 16));
    }
  }

  return (
    <TableHead className="relative overflow-hidden select-none">
      <HoverHint text={t(COLUMN_LABEL_KEYS[id])} whenCut>
        <span className="block truncate pr-2">{children}</span>
      </HoverHint>
      <PlainButton
        type="button"
        aria-label={t("resizeColumnAria")}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        className="group absolute inset-y-0 right-0 w-(--target-min) cursor-col-resize touch-none outline-none pointer-coarse:w-(--target-touch)"
      >
        <span
          aria-hidden="true"
          className="group-hover:bg-primary/50 group-active:bg-primary/70 group-focus-visible:bg-primary/60 absolute inset-y-0 right-0 w-1.5"
        />
      </PlainButton>
    </TableHead>
  );
}

/** H59: "staff-only" means no stored audience; staff is never stored. */

export function ColumnLabel({ id }: { id: ColumnId }) {
  const { t, language } = useLocale();
  const hint = useEventZoneHint(language);
  const showHint = hint && (id === "starts" || id === "ends" || id === "publishAt");
  return (
    <>
      {t(COLUMN_LABEL_KEYS[id])}
      {showHint && <span className="text-muted-foreground ml-1 font-normal">{hint}</span>}
    </>
  );
}

const FROZEN_COLUMNS: ColumnId[] = ["starts", "ends", "item"];

const FROZEN_CLASSES = cn(
  "md:[&_[data-item-row]>td:nth-child(-n+4)]:sticky md:[&_[data-item-row]>td:nth-child(-n+4)]:z-raised",
  "md:[&_[data-item-row]>td:nth-child(-n+4)]:bg-background",
  "md:[&_[data-item-row][data-state=selected]>td:nth-child(-n+4)]:bg-accent",
  // The hover tone is translucent, so it goes over the background that hides the scrolled columns.
  "md:[&_[data-item-row]:not([data-state=selected]):hover>td:nth-child(-n+4)]:bg-[image:linear-gradient(var(--row-hover),var(--row-hover))]",
  "md:[&_[data-item-row]:not([data-state=selected]):has([aria-expanded=true])>td:nth-child(-n+4)]:bg-[image:linear-gradient(var(--row-hover),var(--row-hover))]",
  // The focused cell stops beside the frozen columns, never under them (WCAG 2.2 2.4.11).
  "md:[&>[data-slot=table-container]]:scroll-pl-(--freeze-end)",
  // An open editor is wider than its column, so its cell goes over the frozen one beside it.
  "md:[&_[data-item-row]>td:nth-child(-n+4):has([data-inline-editor])]:z-sticky",
  "md:[&_thead_th:nth-child(-n+4)]:z-pinned",
  "md:[&_[data-item-row]>td:nth-child(1)]:left-0 md:[&_thead_th:nth-child(1)]:left-0",
  "md:[&_[data-item-row]>td:nth-child(2)]:left-(--freeze-2) md:[&_thead_th:nth-child(2)]:left-(--freeze-2)",
  "md:[&_[data-item-row]>td:nth-child(3)]:left-(--freeze-3) md:[&_thead_th:nth-child(3)]:left-(--freeze-3)",
  "md:[&_[data-item-row]>td:nth-child(4)]:left-(--freeze-4) md:[&_thead_th:nth-child(4)]:left-(--freeze-4)",
);

/** H59 */
export function sheetFrame(columns: ColumnId[], widths: Record<ColumnId, number>, lead: number) {
  const frozen = lead > 0 && FROZEN_COLUMNS.every((id, index) => columns[index] === id);
  return {
    className: cn(
      "table-scroll-cue overflow-hidden",
      "[&>[data-slot=table-container]]:max-h-[max(20rem,calc(100dvh-var(--sheet-top,14rem)-1.5rem))]",
      "[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-sticky [&_thead_th]:bg-background",
      frozen && FROZEN_CLASSES,
    ),
    style: {
      "--freeze-2": `${lead}px`,
      "--freeze-3": `${lead + widths.starts}px`,
      "--freeze-4": `${lead + widths.starts + widths.ends}px`,
      "--freeze-end": `${lead + widths.starts + widths.ends + widths.item}px`,
    } as React.CSSProperties,
  };
}

export function measureSheetTop(node: HTMLElement | null) {
  if (!node) return;
  const measure = () =>
    node.style.setProperty("--sheet-top", `${node.getBoundingClientRect().top + window.scrollY}px`);
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(document.body);
  return () => observer.disconnect();
}
