# How to show a programme: research (H47, H48, H70)

Question: how should the staff schedule show many activities, several of them overlapping, some without a room?

## What others do

| Tool | Finding |
|---|---|
| [pretalx](https://docs.pretalx.org/user/schedule/) | The editor is a time grid with rooms as columns; overlaps and double bookings raise warnings; unscheduled sessions wait in a sidebar; rooms without sessions are hidden publicly; the single-column view drops concurrent breaks. |
| [Sessionize](https://sessionize.com/playbook/schedule-builder) | Builder is a room-by-time grid with days as tabs, plenaries spanning all rooms, resize from the bottom edge. [Embeds](https://sessionize.com/playbook/embedding) offer a grid or a plain list; category colour stays in the builder. |
| [Rundown Studio](https://rundownstudio.app/docs/rundown/rundown-basics/) | A cue table: start, duration, title. A soft start follows the previous cue; gaps and overlaps are shown with a fix action. |
| [Ontime](https://docs.getontime.no/concepts/rundown/) | An ordered list of events and groups with computed expected times; the timeline is a separate view. |

Sched, Whova, Luma, PheedLoop, Cuez, Swoogo and Google Calendar were visited, but the pages read say nothing usable about layout, so no claim rests on them. Eventbrite, Eventeny, Cvent, Show Cues, Notion, Linear and Outlook were not read. None of the pages read document pixel scale, gap compression, minimum block size or title truncation: those choices below are ours.

## Recommendation

1. **Edit in the list, understand the day in the calendar.** Live rundown tools edit in a table; conference tools draw a time grid. hackOS keeps both, with the sheet as the editor.
2. **Vertical time axis, one section per day.** Titles get horizontal room and the page scrolls the way it already does. The previous horizontal 24-hour row per day cut titles to two letters.
3. **Lanes per overlap group, not room columns.** Rooms here are free text and often empty, so a room matrix would have an arbitrary column set and a large "no room" one.
4. **Cut each day to its hours in use**, without compressing gaps inside it: a gap must look like a gap, and dragging needs a linear scale.
5. **Colour by activity kind with a legend**, using the same category styles as the public agenda.
6. **No chained start times.** Programme activities have fixed times (meals, ceremonies); deriving each from the previous one would move published items silently.

## Discarded

- **Room columns** (pretalx, Sessionize): see 3. Worth revisiting if rooms become a managed list.
- **Horizontal timeline**: the previous layout; unreadable titles and no room for concurrency.
- **Computed rundown** (Rundown Studio, Ontime): suits a single stage run live, not a multi-room hackathon.

## Known limit

A day that starts with the tail of an overnight activity shows the empty hours until the morning.
