# Schedule: calendar and categories (H26, H48, H51, H70)

How the staff schedule is shown and edited as a calendar, why it looks like that, and how to add a category. The API is in
[logistics](../api/logistics.md), the public timetable and the item editor in [web screens](../web/screens.md#schedule-h44-h48-h59) and
sponsor slots in [sponsor planning](./sponsor-planning.md).

## List and calendar

`/schedule` has both, with the same search, filters and editor. The browser remembers the last one used. The list is for editing many items; the
calendar, for seeing the day.

### Layout and why

| Decision | Reason |
|---|---|
| Hours go down and each day is a column | Titles need width. With hours across they were cut to two letters |
| Activities at the same time share the width. There are no columns by room | Rooms are free text and often empty, so the columns would be arbitrary. Worth looking at again if rooms become a list |
| No activity starts "after the previous one" | The hours are fixed (meals, ceremonies). Chaining them would move published items without anyone noticing |
| Colour by category, with a legend | The same colours as in the public timetable |
| Three hours or more without activities fold | The day fits. An hour is left free at each side to create or drag there |

The days are those of the event, those with activities and the one chosen in the date picker. An activity that crosses midnight is drawn in both. A
short one is drawn 30 minutes tall so it can be read, and lanes follow what is drawn. The real times are what is shown and edited.

### Editing on the calendar

It needs `schedule:manage`; with `schedule:read` it only shows.

| | Create | Move | Change start or end |
|---|---|---|---|
| Mouse | Drag on empty space | Drag | Drag an edge |
| Touch | Hold 250 ms and drag | The same | The same |
| Keyboard | New item | Up and down | Alt for the start and Shift for the end, with the arrows |

- Times go in steps of 30 minutes. Moving keeps the duration, and Escape cancels a drag.
- A time the clock change skips is refused when dragging. The keyboard moves real minutes, so it crosses it.
- **Changing the time of a published activity is immediate for everyone.** The notice offers Undo for six seconds.

The days, lanes and time conversions are in `calendar-model.ts`. The dragging is shared with the hours of the help desk
(`apps/web/src/lib/timeline-geometry.ts`), and the grid with the public timetable (`components/common/time-grid.tsx`).

## Categories

Meal, workshop, talk, ceremony… `packages/shared/src/activity-kinds.ts` is the only list. From it come the filters and forms of web and
mobile, the reminders (H51), the scanner (H25, H26) and what the API accepts in `schedule.type`.

### Add one

1. An entry in `KINDS`:

   ```ts
   hike: { symbol: "figure.walk", scan: "activity" },
   ```

   `symbol` is an SF Symbol. `scan: "meal"` gives it everything meals have: it can always be scanned, everyone is entitled and repeats are counted.

2. Its two names in es, gl and en, with these keys:

   | Key | File | Text |
   |---|---|---|
   | `typeHike` | `packages/shared/locales/{es,gl,en}/common.json` | Singular: "Hike" |
   | `kindHike` | `packages/shared/locales/{es,gl,en}/web.json` | Plural, for the reminders: "Hikes" |

3. If the symbol is new, its Android equivalent in `ANDROID_SYMBOL_NAMES` (`apps/mobile/lib/symbol-names.ts`).

The type check fails without a name or a symbol, and `pnpm check:copy` without a language. Never compare with `'meal'`: use
`isMealActivityKind` or `MEAL_ACTIVITY_KINDS`, also in SQL.

### Remove one

Delete its entry and its names. The API stops accepting it, and the items that had it keep it and are shown with a generic name. If they must
change, do it in a migration.
