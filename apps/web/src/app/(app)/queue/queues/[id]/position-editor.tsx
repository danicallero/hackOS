"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { useFocusWhenSettled } from "@/hooks/use-focus-when-settled";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useLocale } from "@/lib/i18n";

/**
 * H30: moving a team shifts the others, so only Enter confirms it; leaving the field keeps a
 * changed number open instead of saving or dropping it.
 */
export function PositionEditor({
  team,
  position,
  movable,
  busy,
  onMove,
}: {
  team: string;
  /** A called team has no rank. */
  position: number | null;
  movable: boolean;
  busy: boolean;
  onMove: (position: number) => Promise<void>;
}) {
  const { t } = useLocale();
  const current = String(position ?? 1);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const control = useRef<HTMLDivElement>(null);
  const focusWhenSettled = useFocusWhenSettled(busy);
  useUnsavedChangesGuard(draft !== null && draft !== current && !busy);

  function close() {
    setDraft(null);
    setInvalid(false);
  }
  const focusButton = () =>
    focusWhenSettled(() => control.current?.querySelector("button")?.focus());

  async function confirm(typed: string) {
    const requested = Number(typed);
    if (!Number.isInteger(requested) || requested < 1) {
      setInvalid(true);
      return;
    }
    close();
    if (requested !== position) await onMove(requested);
    focusButton();
  }

  return (
    <div ref={control} className="shrink-0">
      {draft === null ? (
        <Button
          type="button"
          variant="ghost"
          disabled={!movable || busy}
          aria-label={
            position === null
              ? t("moveTeamToPosition", { team })
              : `${t("editScheduleFieldAria", { field: t("moveTeamToPosition", { team }) })}: #${position}`
          }
          onClick={() => setDraft(current)}
          className="text-foreground hover:bg-muted/60 w-10 shrink-0 px-1.5 tabular-nums disabled:pointer-events-none disabled:opacity-100"
        >
          {position !== null && `#${position}`}
        </Button>
      ) : (
        <>
          <Input
            autoFocus
            type="number"
            min={1}
            inputMode="numeric"
            aria-label={t("moveTeamToPosition", { team })}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void confirm(event.currentTarget.value);
              } else if (event.key === "Escape") {
                close();
                focusButton();
              }
            }}
            onBlur={() => {
              if (draft === current) close();
            }}
            className="w-14 text-center tabular-nums"
          />
          {invalid && (
            <FieldError id={errorId} className="mt-1 max-w-40">
              {t("wholeNumberRequired")}
            </FieldError>
          )}
        </>
      )}
    </div>
  );
}
