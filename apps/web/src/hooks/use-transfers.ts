"use client";

import { useEffect, useRef, useState } from "react";

interface TransferJob {
  name: string;
  /** Bytes to move. */
  size: number;
  run: (signal: AbortSignal, onProgress: (bytes: number) => void) => Promise<unknown>;
  /** Which of its files a refusal is about, when it carries several. */
  blame?: (error: unknown) => string[];
}

export interface Transfer {
  id: string;
  name: string;
  status: "waiting" | "active" | "failed";
  /** From 0 to 100. */
  percent: number;
  /** Why it failed. */
  error: unknown;
  /** The names `blame` gave. */
  blamed: string[];
}

const FRESH = { status: "waiting", percent: 0, error: null, blamed: [] as string[] } as const;

/**
 * Large uploads or downloads, one at a time so each gets the whole connection. A finished one
 * leaves the list, a failed one stays until someone retries or dismisses it, and leaving the page
 * cancels them all.
 */
export function useTransfers() {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const jobs = useRef(new Map<string, TransferJob>());
  const queue = useRef<string[]>([]);
  const current = useRef<{ id: string; controller: AbortController } | null>(null);

  useEffect(
    () => () => {
      queue.current = [];
      current.current?.controller.abort();
    },
    [],
  );

  const change = (id: string, patch: Partial<Transfer>) =>
    setTransfers((all) => all.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  function forget(id: string) {
    jobs.current.delete(id);
    setTransfers((all) => all.filter((item) => item.id !== id));
  }

  async function runNext(): Promise<void> {
    if (current.current) return;
    const id = queue.current.shift();
    const job = id && jobs.current.get(id);
    if (!id || !job) return;
    const controller = new AbortController();
    current.current = { id, controller };
    change(id, { status: "active" });
    let shown = 0;
    try {
      await job.run(controller.signal, (bytes) => {
        // The bytes of the request around a file, or of the ZIP around its files, are not in `size`.
        const percent = Math.min(100, Math.floor((bytes / job.size) * 100));
        if (percent === shown) return;
        shown = percent;
        change(id, { percent });
      });
      forget(id);
    } catch (error) {
      if (controller.signal.aborted) forget(id);
      else change(id, { status: "failed", error, blamed: job.blame?.(error) ?? [] });
    }
    current.current = null;
    return runNext();
  }

  function enqueue(ids: string[]) {
    queue.current.push(...ids);
    void runNext();
  }

  return {
    transfers,
    busy: transfers.some(({ status }) => status !== "failed"),
    start(added: readonly TransferJob[]) {
      const items = added.map((job) => {
        const id = crypto.randomUUID();
        jobs.current.set(id, job);
        return { ...FRESH, id, name: job.name };
      });
      setTransfers((all) => [...all, ...items]);
      enqueue(items.map(({ id }) => id));
    },
    retry(id: string) {
      change(id, FRESH);
      enqueue([id]);
    },
    /** Cancels one that is waiting or active, and dismisses a failed one. */
    remove(id: string) {
      if (current.current?.id === id) {
        current.current.controller.abort();
        return;
      }
      queue.current = queue.current.filter((waiting) => waiting !== id);
      forget(id);
    },
  };
}

export type Transfers = ReturnType<typeof useTransfers>;
