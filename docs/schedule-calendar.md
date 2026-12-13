# Schedule calendar (H70)

The staff schedule offers list and calendar views. The browser remembers the selected view locally; both views use the same search and filters. The calendar draws event-zone days on a 24-hour axis, with separate lanes for overlaps and a date picker for adding a day. It splits activities crossing midnight across days.

Holders of `schedule:manage` can drag an empty area to prefill the creation form, drag an activity to move it, or drag an edge to resize it. The New item form is the keyboard route to creation. Focus an activity and use left/right arrows to move it in 30-minute steps, Shift plus arrows to resize its end, or Alt plus arrows to resize its start; Enter opens its editor. Changes to the time of a published activity require confirmation, including in its full editor. `schedule:read` holders see a non-interactive calendar. Invalid event-zone wall times are rejected, including gaps caused by daylight-saving transitions.

The drag snapping and span geometry are shared with the help-desk availability timeline in `apps/web/src/lib/timeline-geometry.ts`. Calendar lane assignment and event-zone conversion live in `apps/web/src/app/(app)/schedule/calendar-model.ts`; the list and calendar share schedule loading and mutations.
