"use client";

import { useId, useState } from "react";
import { InlineTextForm, inlineEditorTriggerId } from "@/components/common/inline-text-form";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";

/**
 * H30: moving a team shifts the others, so it takes Enter or the save button; leaving the field
 * keeps a changed number open instead of saving or dropping it.
 */
export function PositionEditor({
  team,
  position,
  minPosition,
  movable,
  busy,
  onMove,
}: {
  team: string;
  /** Null once the team is in the room. */
  position: number | null;
  minPosition: number;
  movable: boolean;
  busy: boolean;
  onMove: (position: number) => Promise<void>;
}) {
  const { t } = useLocale();
  const id = useId();
  const [editing, setEditing] = useState(false);
  const label = t("moveTeamToPosition", { team });

  if (editing)
    return (
      <InlineTextForm
        id={id}
        label={label}
        value={String(position ?? minPosition)}
        required
        numeric
        validate={(next) =>
          Number.isInteger(Number(next)) &&
          (Number(next) >= minPosition || Number(next) === position)
            ? null
            : t("queuePositionFrom", { min: minPosition })
        }
        onSave={async (next) => {
          if (Number(next) !== position) await onMove(Number(next));
          return true;
        }}
        onClose={() => setEditing(false)}
        closesOnLeave
        className="w-32 shrink-0"
      />
    );

  return (
    <Button
      id={inlineEditorTriggerId(id)}
      type="button"
      variant="ghost"
      disabled={!movable || busy}
      onClick={() => setEditing(true)}
      className="text-foreground hover:bg-row-hover w-10 shrink-0 px-1.5 tabular-nums disabled:pointer-events-none disabled:opacity-100"
    >
      <span className="sr-only">
        {position === null ? label : `${t("editScheduleFieldAria", { field: label })}: `}
      </span>
      {position !== null && `#${position}`}
    </Button>
  );
}
