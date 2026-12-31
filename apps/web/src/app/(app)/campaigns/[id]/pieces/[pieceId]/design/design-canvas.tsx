"use client";

import type { DesignBox, DesignLayer } from "@hackos/shared/campaign-design";
import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-formats";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import { useCallback, useEffect, useRef, useState } from "react";
import { PlainButton } from "@/components/common/plain-button";
import { surfaceVariants } from "@/components/ui/surface";
import { useElementSize } from "@/hooks/use-element-size";
import { artRatio } from "@/lib/design-edit";
import {
  type Guide,
  HANDLES,
  type Handle,
  moveBox,
  resizeBox,
  type Snapped,
  snapLines,
} from "@/lib/design-geometry";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PieceFrames, useSettledPiece } from "../piece-frames";
import type { ShownPiece } from "../use-piece-preview";
import { layerName } from "./layer-copy";
import { canMove, type DesignEditor } from "./use-design-editor";

/** On a phone the texts follow, as in the preview of any other piece. */
const NARROW_MAX_HEIGHT = 440;
/** On the screen, so lining up feels the same whatever the size of the piece. */
const SNAP_PX = 6;
/** Less than this is a press and not a drag. */
const DRAG_FROM_PX = 3;
const ARROWS: Record<string, { x: number; y: number }> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

interface Drag extends Snapped {
  id: string;
}

const isEmpty = ({ kind, id }: DesignLayer, variant: CampaignPieceVariant) =>
  (kind === "text" && !variant.fields[id]?.trim()) ||
  (kind === "image" && variant.images[id] === undefined);

/** A drawing would only leave air around it. */
const keepsRatio = (layer: DesignLayer) => layer.kind === "brand" && artRatio(layer.art) !== null;

/**
 * #1420, H55: the piece as the render worker draws it, with its layers under the pointer. Moving
 * one moves that same drawing, so what is seen while dragging is what the file will have.
 */
export function DesignCanvas({
  editor,
  variant,
  piece,
  title,
  isWide,
  editable,
  onWrite,
}: {
  editor: DesignEditor;
  variant: CampaignPieceVariant;
  piece: ShownPiece | null;
  title: string;
  isWide: boolean;
  editable: boolean;
  /** Takes the person to the words of a text. */
  onWrite: () => void;
}) {
  const { t } = useLocale();
  const { design, format, placements, selected } = editor;
  const { width, height } = CAMPAIGN_FORMATS[format];
  const area = useElementSize<HTMLDivElement>();
  const scale = Math.min(
    area.width / width,
    (isWide ? area.height : NARROW_MAX_HEIGHT) / height,
    1,
  );
  const { frames, shown, onSettled } = useSettledPiece(piece);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragging = useRef<AbortController | null>(null);
  useEffect(() => () => dragging.current?.abort(), []);

  const boxOf = useCallback(
    (id: string): DesignBox | undefined => (drag?.id === id ? drag.box : placements.get(id)?.box),
    [drag, placements],
  );
  const adjust = useCallback(
    (page: Document) => {
      for (const element of page.querySelectorAll<HTMLElement>("[data-design-layer]")) {
        const index = design.layers.findIndex(({ id }) => id === element.dataset.designLayer);
        const layer = design.layers[index];
        const box = layer && boxOf(layer.id);
        element.style.display = box && !layer.hidden ? "" : "none";
        if (!box) continue;
        for (const side of ["left", "top", "width", "height"] as const) {
          element.style[side] = `${box[side]}px`;
        }
        element.style.zIndex = String(index);
        element.style.opacity = String(layer.opacity / 100);
      }
    },
    [design.layers, boxOf],
  );
  const drawn = frames.filter((frame) => frame.format === format);
  const isDrawn = shown?.format === format;

  function startDrag(event: React.PointerEvent, layer: DesignLayer, handle: Handle | null) {
    const box = placements.get(layer.id)?.box;
    if (event.button !== 0 || !box || dragging.current) return;
    const origin = { x: event.clientX, y: event.clientY };
    const others = design.layers.flatMap(({ id, hidden }) => {
      const other = placements.get(id)?.box;
      return id === layer.id || hidden || !other ? [] : [other];
    });
    const lines = snapLines(format, others);
    let last: Snapped | null = null;
    const controller = new AbortController();
    dragging.current = controller;
    const finish = (keeps: boolean) => {
      controller.abort();
      dragging.current = null;
      setDrag(null);
      if (keeps && last) editor.place(layer.id, { box: last.box });
      // A handle takes the focus away, and the arrow keys have to go on moving the layer.
      const own = `[data-canvas-layer="${layer.id}"]`;
      area.ref.current?.querySelector<HTMLElement>(own)?.focus({ preventScroll: true });
    };
    const { signal } = controller;
    window.addEventListener(
      "pointermove",
      (move) => {
        const [x, y] = [move.clientX - origin.x, move.clientY - origin.y];
        if (!last && Math.hypot(x, y) < DRAG_FROM_PX) return;
        const reach = move.ctrlKey || move.metaKey ? 0 : SNAP_PX / scale;
        const by = { x: x / scale, y: y / scale };
        if (handle) {
          last = resizeBox(box, handle, by, {
            ...{ lines, reach, fromCenter: move.altKey },
            keepsRatio: keepsRatio(layer) || move.shiftKey,
          });
        } else {
          // Shift keeps it on one line, as in any other editor.
          const straight = Math.abs(x) >= Math.abs(y) ? { ...by, y: 0 } : { ...by, x: 0 };
          last = moveBox(box, move.shiftKey ? straight : by, { lines, reach });
        }
        setDrag({ id: layer.id, ...last });
      },
      { signal },
    );
    window.addEventListener("pointerup", () => finish(true), { signal });
    window.addEventListener("pointercancel", () => finish(false), { signal });
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape") return;
        key.preventDefault();
        key.stopPropagation();
        finish(false);
      },
      { signal, capture: true },
    );
  }

  function onKeyDown(event: React.KeyboardEvent, layer: DesignLayer) {
    const arrow = ARROWS[event.key];
    const box = placements.get(layer.id)?.box;
    if (arrow && box && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      const by = event.shiftKey ? 10 : 1;
      const moved = { ...box, left: box.left + arrow.x * by, top: box.top + arrow.y * by };
      editor.place(layer.id, { box: moved }, `nudge-${layer.id}`);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      editor.remove(layer.id);
    } else if (event.key === "Escape") {
      editor.select(null);
    }
  }

  const styleOf = (box: DesignBox) => ({
    left: box.left * scale,
    top: box.top * scale,
    width: box.width * scale,
    height: box.height * scale,
  });
  const selectedBox = selected && !selected.hidden ? boxOf(selected.id) : undefined;
  return (
    <div
      data-design-canvas=""
      tabIndex={-1}
      className={cn(
        surfaceVariants({ padding: "none" }),
        "overflow-hidden bg-muted p-6 outline-none max-sm:p-3",
      )}
      onPointerDown={(event) => {
        const isLayer = (event.target as Element).closest("[data-canvas-layer], [data-handle]");
        if (!isLayer) editor.select(null);
      }}
    >
      <div
        ref={area.ref}
        // One size for every format, with the languages above and the save bar below in sight.
        className={cn("grid items-center", isWide && "h-[clamp(20rem,calc(100dvh-24rem),45rem)]")}
      >
        <div
          className="relative mx-auto select-none"
          style={{ width: Math.round(width * scale), height: Math.round(height * scale) }}
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-control bg-background">
            <PieceFrames
              frames={drawn}
              shown={shown}
              scale={scale}
              title={title}
              adjust={adjust}
              onSettled={onSettled}
            />
          </div>
          {editable &&
            design.layers.map((layer) => {
              const box = boxOf(layer.id);
              if (!box || layer.hidden || !canMove(layer)) return null;
              const name = layerName(layer, variant, t);
              const isSelected = layer.id === selected?.id;
              const blank = !isDrawn || isEmpty(layer, variant);
              return (
                <PlainButton
                  key={layer.id}
                  data-canvas-layer={layer.id}
                  aria-label={name}
                  aria-pressed={isSelected}
                  onFocus={() => editor.select(layer.id)}
                  onPointerDown={(event) => {
                    editor.select(layer.id);
                    startDrag(event, layer, null);
                  }}
                  onDoubleClick={() => layer.kind === "text" && onWrite()}
                  onKeyDown={(event) => onKeyDown(event, layer)}
                  style={styleOf(box)}
                  className={cn(
                    "absolute grid cursor-move place-items-center overflow-hidden hover:outline-1 hover:outline-primary hover:ring-2 hover:ring-background",
                    isSelected && "touch-none",
                    blank &&
                      "border border-dashed border-foreground/50 bg-background/60 text-foreground",
                  )}
                >
                  {blank && <span className="max-w-full truncate px-2 type-meta">{name}</span>}
                </PlainButton>
              );
            })}
          {drag?.guides.map((guide) => (
            <GuideLine key={guide.axis} guide={guide} scale={scale} />
          ))}
          {editable && selected && selectedBox && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-raised outline-2 outline-primary ring-3 ring-background"
              style={styleOf(selectedBox)}
            >
              {canMove(selected) &&
                HANDLES.map((handle) => (
                  <ResizeHandle
                    key={`${handle.x} ${handle.y}`}
                    handle={handle}
                    onPointerDown={(event) => startDrag(event, selected, handle)}
                  />
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function GuideLine({ guide: { axis, at }, scale }: { guide: Guide; scale: number }) {
  return (
    <div
      aria-hidden="true"
      data-guide={axis}
      className={cn(
        "pointer-events-none absolute z-raised bg-destructive ring-1 ring-background",
        axis === "x" ? "inset-y-0 w-px" : "inset-x-0 h-px",
      )}
      style={axis === "x" ? { left: at * scale } : { top: at * scale }}
    />
  );
}

const CURSORS = [
  "cursor-nwse-resize",
  "cursor-nesw-resize",
  "cursor-ew-resize",
  "cursor-ns-resize",
];
const cursorOf = ({ x, y }: Handle) => CURSORS[y === 0 ? 2 : x === 0 ? 3 : x === y ? 0 : 1];

/** The size fields do the same from the keyboard. */
function ResizeHandle({
  handle,
  onPointerDown,
}: {
  handle: Handle;
  onPointerDown: (event: React.PointerEvent) => void;
}) {
  return (
    <span
      data-handle={`${handle.x} ${handle.y}`}
      onPointerDown={onPointerDown}
      className={cn(
        "pointer-events-auto absolute grid size-5 -translate-1/2 touch-none place-items-center",
        cursorOf(handle),
      )}
      style={{ left: `${(handle.x + 1) * 50}%`, top: `${(handle.y + 1) * 50}%` }}
    >
      <span className="size-2.5 rounded-mark border-2 border-primary bg-background" />
    </span>
  );
}
