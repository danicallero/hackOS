"use client";

import type { CampaignDesign } from "@hackos/shared/campaign-design";
import type { CampaignFormatId, CampaignPiecePreview } from "@hackos/shared/campaign-render";
import type { CampaignPiece, CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { useEffect, useRef, useState } from "react";
import { piecesApi } from "@/lib/campaign-pieces";

/** The API draws 90 a minute for one person, so writing without a rest never spends them. */
export const PREVIEW_PAUSE_MS = 800;

export interface ShownPiece extends CampaignPiecePreview {
  /** What it was drawn from. */
  key: string;
  language: Language;
  format: CampaignFormatId;
}

export function usePiecePreview(
  { campaignId, id }: Pick<CampaignPiece, "campaignId" | "id">,
  {
    language,
    format,
    variant,
    design,
    look = "",
  }: {
    language: Language;
    format: CampaignFormatId;
    /** Null while something the template needs is missing or does not fit. */
    variant: CampaignPieceVariant | null;
    design?: CampaignDesign;
    /** What one press changes in the piece: another one is drawn without waiting either. */
    look?: string;
  },
) {
  const [shown, setShown] = useState<ShownPiece | null>(null);
  const [failure, setFailure] = useState<{ key: string; error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const body = variant && { language, format, variant, ...(design && { design }) };
  const key = JSON.stringify(body);
  const request = useRef(body);
  request.current = body;
  /** Only typing waits: another tab or format is one press. */
  const askedView = useRef("");
  const view = `${language} ${format} ${look}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is a retry nonce that asks again.
  useEffect(() => {
    const asked = request.current;
    if (!asked) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(
      () => {
        askedView.current = view;
        piecesApi.preview({ campaignId, id }, asked, signal).then(
          (piece) => {
            if (signal.aborted) return;
            setShown({ ...piece, key, language: asked.language, format: asked.format });
            setFailure(null);
          },
          (error) => {
            if (!signal.aborted) setFailure({ key, error });
          },
        );
      },
      askedView.current === view ? PREVIEW_PAUSE_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [campaignId, id, key, view, attempt]);

  const error = failure?.key === key ? failure.error : null;
  const isCurrent = shown?.key === key;
  return {
    // Another language's piece must not be taken for this one.
    piece: shown?.language === language ? shown : null,
    isCurrent,
    updating: variant !== null && !isCurrent && error === null,
    error,
    retry: () => {
      askedView.current = "";
      setFailure(null);
      setAttempt((current) => current + 1);
    },
  };
}
