"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

/** Long enough for the pointer to cross other rows on its way to the panel. */
const HOVER_DELAY_MS = 80;

const HEADER = "flex h-8 min-w-0 items-center gap-1 border-b type-label";

/** For the line of a row that the panel shows: read aloud always, seen only where there is no panel. */
export const PREVIEW_INLINE = "lg:pointer-fine:sr-only";

/** The row the panel is showing. */
export const PREVIEWED_ROW = "lg:pointer-fine:data-previewed:bg-row-hover";

const PreviewContext = createContext<{
  active: string | null;
  show: (key: string, now?: boolean) => void;
} | null>(null);

/** Spread on the row, a `list-row` whose link still opens the record. */
export function usePreviewRow(key: string) {
  const preview = useContext(PreviewContext);
  if (!preview) return {};
  return {
    "data-previewed": preview.active === key ? "" : undefined,
    onPointerEnter: () => preview.show(key),
    onFocus: () => preview.show(key, true),
  };
}

/**
 * docs/design/ui-standard.md §1, T1s: a list on the left half and a summary of the row under the pointer
 * on the right. Pressing the row opens the record, so the panel only holds what its page also says.
 */
export function ListPreview<T>({
  label,
  items,
  getKey,
  header,
  title,
  renderPreview,
  children,
}: {
  /** For assistive tech: what the panel is. */
  label: string;
  /** In the order shown; the panel starts on the first. */
  items: readonly T[];
  getKey: (item: T) => string;
  /** The column names over the list. The panel's title takes the same line. */
  header: ReactNode;
  title: (item: T) => ReactNode;
  renderPreview: (item: T) => ReactNode;
  /** The rows, each with `usePreviewRow`. */
  children: ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancel = useCallback(() => clearTimeout(timer.current), []);
  useEffect(() => cancel, [cancel]);
  const show = useCallback(
    (key: string, now = false) => {
      cancel();
      if (now) setActive(key);
      else timer.current = setTimeout(() => setActive(key), HOVER_DELAY_MS);
    },
    [cancel],
  );
  const item = items.find((candidate) => getKey(candidate) === active) ?? items[0];
  const shown = item === undefined ? null : getKey(item);
  const context = useMemo(() => ({ active: shown, show }), [shown, show]);
  return (
    <div
      data-slot="list-preview"
      className="grid min-w-0 items-start gap-x-(--column-gap) lg:pointer-fine:grid-cols-2"
    >
      <div className="min-w-0" onPointerLeave={cancel}>
        <div className={cn(HEADER, "list-row text-muted-foreground")}>{header}</div>
        <PreviewContext.Provider value={context}>{children}</PreviewContext.Provider>
      </div>
      {item !== undefined && (
        <section
          aria-label={label}
          className="sticky top-(--sticky-top-offset) hidden min-w-0 lg:pointer-fine:block"
          data-slot="list-preview-panel"
        >
          <div className={HEADER}>
            <h2 className="min-w-0 truncate type-label">{title(item)}</h2>
          </div>
          <div className="space-y-(--space-within-section) py-3">{renderPreview(item)}</div>
        </section>
      )}
    </div>
  );
}
