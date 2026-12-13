# Schedule calendar (H70)

The staff schedule offers list and calendar views. The browser remembers the selected view locally; both views use the same search and filters.

## Days and layout

Each row is one event-zone day on a 24-hour axis, with separate lanes for overlaps. The rows are the event days (`eventStartsAt` to `eventEndsAt` from `GET /api/public/event`), every day an activity covers, and the day chosen in the date picker (from the year 2000 on); days in between are not filled in. Event days appear even when empty. If the event request fails there are simply no event days. Activities crossing midnight are split across days, and one ending at 24:00 ends at 00:00 of the next calendar date.

Each piece is drawn at least 30 minutes wide, inside its day, and lanes follow the drawn width. This covers short activities and those in the repeated autumn hour whose wall-clock end precedes their start. Labels and edits use the real instants.

## Editing

Holders of `schedule:manage` can drag an empty area to prefill the creation form, drag an activity to move it, or drag an edge to resize it. Pointer travel under 4px is a click: it opens the editor on an activity and does nothing on empty space. Escape cancels a drag. Dragging snaps to 30 minutes.

The New item form is the keyboard route to creation. Focus an activity and use left/right arrows to move it in 30-minute steps, Shift plus arrows to resize its end, or Alt plus arrows to resize its start; Enter opens its editor. Arrow steps are real minutes, so they cross daylight-saving gaps.

A move keeps the real duration. Resizing changes only the dragged edge, never below 30 minutes or the current length if shorter. Pointer drops and creations on a wall time skipped by daylight saving are rejected.

Changes to the time of a published activity require confirmation, including in its full editor unless the same save hides it. `schedule:read` holders see a non-interactive calendar that scrolls horizontally on narrow screens.

The drag snapping and span geometry are shared with the help-desk availability timeline in `apps/web/src/lib/timeline-geometry.ts`. Calendar days, lane assignment and event-zone conversion live in `apps/web/src/app/(app)/schedule/calendar-model.ts`; the list and calendar share schedule loading and mutations.
