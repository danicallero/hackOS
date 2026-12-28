"use client";

import {
  createContext,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
} from "react";

interface Slot {
  host: HTMLElement | null;
  setHost: (host: HTMLElement | null) => void;
  owner: string | null;
  setOwner: (update: (owner: string | null) => string | null) => void;
}

const ToolbarSortContext = createContext<Slot | null>(null);

/** docs/design/ui-standard.md §3: a phone's list has no headers to sort by, so its toolbar holds the order. */
export function ToolbarSortProvider({ children }: { children: React.ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [owner, setOwner] = useState<string | null>(null);
  const value = useMemo(() => ({ host, setHost, owner, setOwner }), [host, owner]);
  return <ToolbarSortContext value={value}>{children}</ToolbarSortContext>;
}

export function ToolbarSortSlot() {
  const setHost = useContext(ToolbarSortContext)?.setHost;
  const ref = useCallback(
    (node: HTMLElement | null) => {
      setHost?.(node);
      return () => setHost?.(null);
    },
    [setHost],
  );
  return <div ref={ref} data-slot="toolbar-sort" className="contents" />;
}

/** The toolbar's slot for the first table under it; null for the others and for one in a dialog. */
export function useToolbarSortHost(table: RefObject<HTMLElement | null>, wanted: boolean) {
  const slot = useContext(ToolbarSortContext);
  const id = useId();
  const host = slot?.host ?? null;
  const setOwner = slot?.setOwner;
  useEffect(() => {
    const layout = host?.closest("[data-page-layout]");
    if (!wanted || !setOwner || !layout?.contains(table.current)) return;
    setOwner((owner) => owner ?? id);
    return () => setOwner((owner) => (owner === id ? null : owner));
  }, [wanted, host, setOwner, id, table]);
  return slot?.owner === id ? host : null;
}
