"use client";

import { useEffect } from "react";
import { FullPageError } from "@/components/layout/full-page-error";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Diagnostics go to the console, never to the recovery UI.
    console.error(error);
  }, [error]);

  return <FullPageError kind="unexpected" onRetry={async () => reset()} />;
}
