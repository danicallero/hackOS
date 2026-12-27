import { useCallback, useMemo, useRef, useState } from "react";

export interface OptimisticWrite<T> {
  key: string;
  apply: (state: T) => T;
  /** `target` is what the server should end up holding: its last answer plus this change. */
  send: (target: T) => Promise<T>;
  onFailure: (cause: unknown) => void;
}

type QueuedWrite<T> = OptimisticWrite<T> & { settle: (saved: boolean) => void };

const applyAll = <T>(confirmed: T | null, writes: OptimisticWrite<T>[]): T | null =>
  confirmed === null ? null : writes.reduce<T>((state, write) => write.apply(state), confirmed);

/**
 * Changes that show at once and are saved one after another. What is on screen is always the
 * server's last answer plus the changes still waiting, so a refused change takes back only itself.
 */
export function useOptimisticWrites<T>(confirmed: T | null, onSaved: (saved: T) => void) {
  const [pending, setPending] = useState<QueuedWrite<T>[]>([]);
  const queue = useRef<QueuedWrite<T>[]>([]);
  const draining = useRef(false);
  const latest = useRef({ confirmed, onSaved });
  latest.current = { confirmed, onSaved };

  const drain = useCallback(async () => {
    if (draining.current) return;
    draining.current = true;
    for (let write = queue.current[0]; write; write = queue.current[0]) {
      const base = latest.current.confirmed;
      // The data was taken away (sign-out): its changes must not reach the next account.
      const outcome =
        base === null
          ? null
          : await write.send(write.apply(base)).then(
              (saved) => ({ saved }),
              (cause: unknown) => ({ cause }),
            );
      queue.current = queue.current.slice(1);
      setPending(queue.current);
      const saved = outcome !== null && "saved" in outcome;
      if (saved) {
        latest.current.confirmed = outcome.saved;
        latest.current.onSaved(outcome.saved);
      } else if (outcome) write.onFailure(outcome.cause);
      write.settle(saved);
    }
    draining.current = false;
  }, []);

  const enqueue = useCallback(
    (write: OptimisticWrite<T>) =>
      new Promise<boolean>((settle) => {
        queue.current = [...queue.current, { ...write, settle }];
        setPending(queue.current);
        void drain();
      }),
    [drain],
  );

  /** What is on screen, including changes made since the last render. */
  const current = useCallback(() => applyAll(latest.current.confirmed, queue.current), []);

  return {
    value: useMemo(() => applyAll(confirmed, pending), [confirmed, pending]),
    current,
    enqueue,
    savingKey: pending[0]?.key ?? null,
  };
}
