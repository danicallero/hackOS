# Schedule calendar (H70)

The staff schedule offers a list and a calendar. The browser remembers the selected view locally; both views use the same search and filters.

## Days and layout

The same grid as the public week view (`components/public/day-columns.tsx`): event-zone days as columns under sticky headings, a full 00:00–24:00 axis at 96px an hour, in a viewport that scrolls both ways and opens an hour before the earliest activity (08:00 when empty). Overlapping activities sit side by side and one with no overlap takes the column. Each block shows its title, then start and end and location as its height allows, coloured by activity kind with a legend above (one scrolling line on a phone, where Add day shares the row of the view switch); a line marks the current time. The columns are the event days (`eventStartsAt` to `eventEndsAt` from `GET /api/public/event`), every day an activity covers, and the day chosen in the date picker (from the year 2000 on); days in between are not filled in. If the event request fails there are no event days. Activities crossing midnight are split across days, and one ending at 24:00 ends at 00:00 of the next calendar date.

Each piece is drawn at least 30 minutes tall, inside its day, and lanes follow the drawn height. This covers short activities and those in the repeated autumn hour whose wall-clock end precedes their start. Labels and edits use the real instants.

The home timetable likewise assigns lanes using each block's displayed height, so short consecutive activities do not overlap. Speaker and company marks appear only when the block has enough vertical space for its text.

Why this layout: [rundown research](./schedule-rundown-research.md).

## Editing

A free sponsor slot (H68) is outlined with a dashed border.

Holders of `schedule:manage` can drag an empty area to prefill the creation form, drag an activity to move it, or drag an edge to resize it. Pointer travel under 4px is a click: it opens the editor on an activity and does nothing on empty space. Escape cancels a drag. On touch, a swipe scrolls the calendar, a tap opens the editor, and a 250 ms hold picks up an activity, an edge or empty space. The dragged block shows the time it would take, the calendar scrolls when the pointer nears an edge, and the activity stays at its new time while it saves, returning only if the save fails. Dragging snaps to 30 minutes.

The New item form is the keyboard route to creation. Focus an activity and use up/down arrows to move it in 30-minute steps, Shift plus arrows to resize its end, or Alt plus arrows to resize its start; Enter opens its editor. Arrow steps are real minutes, so they cross daylight-saving gaps.

A move keeps the real duration. Resizing changes only the dragged edge, never below 30 minutes or the current length if shorter. Pointer drops and creations on a wall time skipped by daylight saving are rejected.

A new time for a published activity applies at once, from the calendar or from its full editor when the same save keeps it published; the confirmation toast offers Undo for six seconds, which writes the previous time back. `schedule:read` holders see a non-interactive calendar.

The drag snapping and span geometry are shared with the help-desk availability timeline in `apps/web/src/lib/timeline-geometry.ts`. Calendar days, lane assignment and event-zone conversion live in `apps/web/src/app/(app)/schedule/calendar-model.ts`; `calendar-day.tsx` draws the company hours ([sponsor planning](./sponsor-planning.md)); the list and calendar share schedule loading and mutations.
