# Schedule on the phone (H45, H47-H49, H59)

The agenda, an activity's page and the form to edit it. Categories and the calendar are in
[features/schedule.md](../features/schedule.md).

## Agenda

`app/(tabs)/schedule/index.tsx` lists the activities by day and opens at what is happening now. Pressing the tab again
goes back there; coming from another tab keeps the place.

- `scrollToLocation` counts the section's header as item 0, so row N is `N + 1`. It does nothing while the target has not
  been measured, so `onScrollToIndexFailed` jumps near it first and tries again.
- Listen to `tabPress` on the screen's own navigation object. It is sent to that route, and a listener on the navigator
  never runs.
- The time column takes its width from the phone's clock and text size (`timeColumnWidth`, #2002). At accessibility sizes
  the card takes the whole width and the line of the day is not drawn (#1914).
- The bell on a card turns its reminder on or off. It is placed over the card, because a 44 pt target in the row stretched
  it (#374).
- Everyone filters by type. The audience filter needs `schedule:read` or `schedule:manage`.
- On a Mac the search is a field above the list, because UIKit's search controller crashes there.
- **On Android** each row waits for the list's vertical gesture to fail before it can be swiped, and the time column starts
  no swipe (#626).

There is no push when the schedule changes. The list and the page read again on focus and on each `public-content` signal,
after a random delay of up to 3 seconds, and poll each minute only while that connection is down.

## Pinned dates (H45)

On iOS 26, in one pane, the date of the day in view stays under the bar with the system's soft edge. The native module
`scroll-edge-container` does it; Android and older iOS use the ordinary header. Rebuild the app after changing it, and
judge the edge with a capture that has a card's text behind the date.

These rules each fixed a bug:

| Rule | Without it |
| --- | --- |
| Only the pinned date moves to an overlay outside the list, where the edge attaches | Inside the list the date itself is blurred. Attached to every date, the edge covers the whole page |
| The pin line is the list's own inset, never the safe area | While a page closes, UIKit counts the bar twice and the date stays over the first card (#1904) |
| Its position comes from layout, not from React Native's sticky header (`PinnedDateHeader` replaces it) | It arrives late, and keeps the old inset when the bar shrinks, as on a Duo that unfolds (#2018) |
| Dates are placed again in the layout pass after `contentSize` changes | The date is 8 pt too high after unfolding |
| No date is pinned before the list is shown (`listShown`) | UIKit ignores for good an edge added in a transparent view (#1989) |
| The overlay holds a blank `UIButton` that reaches below the date | A label alone gets a very weak edge |
| The list mounts after the bar reports its height, and the first jump is repeated if it changes | UIKit can report 54 pt and then 116 (#1886) |
| `HeaderInsetSectionList` asks for a slightly different inset on each mount | A new filter reuses a native list that lost its inset |
| Our `react-native-screens` patch accepts the layout that puts the bar back while a modal closes | The bar's height stays wrong after a full-screen modal (#1904) |
| The label measures itself, and makes its font again when the text size changes | React Native cannot measure it (#1930) |
| A date that the next one replaced is hidden | Old dates are read behind the title (#1886) |
| Nothing is painted behind the date or the bar above it: the system's edge is all there is | A hard black band replaces the soft edge and cuts the cards |

Expo Router gives the bar's height before its delayed update ([expo#53691](https://github.com/expo/expo/issues/53691)).
Apple explains these containers in
[Build a UIKit app with the new design](https://developer.apple.com/videos/play/wwdc2025/284/).

## Event time (H45/H47)

Every time of the schedule, reminders, presence and `DateTimeField` is on the event's clock, not the phone's.

- `eventTimezone` comes with `/api/me` and is kept for when there is no connection. Use `formatEventTime` and `eventDayKey`,
  and `useEventTimeZone` to draw again when it changes.
- The zone's name follows a time only when it differs from the phone's.
- Native pickers only know the phone's zone, so `DateTimeField` converts both ways (`toPickerDate`, `fromPickerDate`).
  Props and callbacks are real instants.
- The scan history, scan details, sync queue and Statistics use the phone's clock (`formatDeviceClock`), because they say
  when something happened on this phone. `pnpm check:patterns` allows it only there.

## Activity detail

`app/schedule/[id].tsx` is a [`DetailPage`](./ui.md#detail-bar-titles).

- `lib/activity-action-plan.ts` decides the actions: Scanner for whoever can scan it (highlighted from 30 minutes before
  until 30 after), Edit for managers, the reminder for everyone, Calendar for attendees, and Staff info when there is some.
- At most four are shown, and `test/activity-tile-labels.test.ts` checks that their labels fit in every language.
- Managers see how many people said yes when the activity asks for an answer (`GET /api/schedule/:id/rsvp`).
- Speakers without an account are listed after the others and open nothing (H69).
- The large title is in the content, because a native one moved the bar while the page was dragged back.

## Schedule management

Holders of `schedule:manage` add from the bar on iOS 26 and from a floating button elsewhere, and edit and delete by
swiping. `schedule-form-modal.tsx` has the fields of the web form.

- **Only one language is required.** If the one the form opened in is blank, `prepareScheduleSubmission` uses the first
  one filled and says which in `titleLanguage`.
- Speakers and companies are sent whole and replace the previous ones.
- The attendance switch waits until its settings load.
- Every list of people or companies is an `EntityPicker` (`components/entity-picker.tsx`).
- The form models are shared with the web
  ([shared client models](../features/notifications.md#shared-client-models-1001)).

## Activity reminders on the device

The phone schedules the reminders itself (`lib/local-reminders.ts`). When it does, its limit of 50 and the server's
fallback are in [notifications](../features/notifications.md#device-local-activity-reminders-h51-h59).
