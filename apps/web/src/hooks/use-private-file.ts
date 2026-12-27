"use client";

import { useEffect, useState } from "react";
import { apiFile } from "@/lib/api";

type PrivateFile =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error"; error: unknown };

/**
 * A private file as an address for `<img>` or `<video>`, released when it stops being shown. The
 * API's own address would lose the viewed edition and the reason of a refusal.
 */
export function usePrivateFile(path: string): PrivateFile & { reload: () => void } {
  const [file, setFile] = useState<PrivateFile>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is a retry nonce that re-runs the read.
  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    setFile({ status: "loading" });
    apiFile(path, controller.signal).then(
      (blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setFile({ status: "ready", url });
      },
      (error) => {
        if (!controller.signal.aborted) setFile({ status: "error", error });
      },
    );
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, attempt]);

  return { ...file, reload: () => setAttempt((current) => current + 1) };
}
