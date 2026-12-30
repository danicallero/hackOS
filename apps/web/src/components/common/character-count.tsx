"use client";

import { useEffect, useState } from "react";
import { type I18nText, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const SHOWN_FROM = 0.8;
const SPOKEN_FROM = 0.95;
const SPEECH_PAUSE_MS = 800;

export function overLimit(value: string, max: number): boolean {
  return value.length > max;
}

export function i18nOverLimit(value: I18nText, max: number): boolean {
  return Object.values(value).some((text) => overLimit(text, max));
}

/**
 * Goes under a text of several lines with a limit; the control keeps no `maxLength`, which would
 * cut a pasted text in silence. The caller marks it invalid with `overLimit` and links `id`.
 */
export function CharacterCount({ id, value, max }: { id: string; value: string; max: number }) {
  const { t } = useLocale();
  const count = value.length;
  const over = overLimit(value, max);
  const shown = count >= max * SHOWN_FROM;
  const left = over
    ? t("charactersOver", { count: count - max })
    : count >= max * SPOKEN_FROM
      ? t("charactersLeft", { count: max - count })
      : "";
  const [spoken, setSpoken] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSpoken(left), SPEECH_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [left]);
  return (
    <div>
      <p
        id={id}
        className={cn(
          "text-xs tabular-nums",
          over ? "text-destructive" : "text-muted-foreground",
          !shown && "sr-only",
        )}
      >
        {over ? (
          left
        ) : (
          <>
            <span aria-hidden="true">
              {count} / {max}
            </span>
            <span className="sr-only">{t("charactersUsed", { count, max })}</span>
          </>
        )}
      </p>
      <span role="status" className="sr-only">
        {spoken}
      </span>
    </div>
  );
}
