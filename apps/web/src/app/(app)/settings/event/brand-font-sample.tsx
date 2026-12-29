"use client";

import type { BrandFile } from "@hackos/shared/brand";
import { useEffect, useEffectEvent, useState } from "react";
import { brandFilesApi } from "@/lib/brand-files";

/** The bytes are private, so the font is read by the API client and not by a style sheet. */
export function BrandFontSample({
  file: { slot, sha256 },
  onError,
}: {
  file: BrandFile;
  onError: (error: unknown) => void;
}) {
  const family = `brand-${sha256}`;
  const [isReady, setReady] = useState(false);
  const fail = useEffectEvent(onError);

  useEffect(() => {
    const reading = new AbortController();
    let face: FontFace | null = null;
    async function load() {
      const bytes = await (await brandFilesApi.read(slot, reading.signal)).arrayBuffer();
      const loaded = await new FontFace(family, bytes).load();
      if (reading.signal.aborted) return;
      face = loaded;
      document.fonts.add(loaded);
      setReady(true);
    }
    load().catch((error: unknown) => {
      if (!reading.signal.aborted) fail(error);
    });
    return () => {
      reading.abort();
      if (face) document.fonts.delete(face);
      setReady(false);
    };
  }, [slot, family]);

  return (
    isReady && (
      <span aria-hidden="true" className="text-5xl text-foreground" style={{ fontFamily: family }}>
        Aa
      </span>
    )
  );
}
