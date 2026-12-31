# Applications (H12-H15, H57)

The phone follows, scores and decides applications. Filling a form in, creating forms, waves and sending many decisions
at once stay on the web.

## My applications

`others/my-applications` lists `GET /api/me/applications` and opens each one by its **form** id, the one a notice and the
web address carry.

- The page says what happens now, until when, and offers the one thing the state allows: confirm or give up the place,
  leave the waitlist, or continue a draft on the web.
- An accepted place whose time is over reads as expired before the server marks it.
- Confirming reads `/api/me` again: the place brings a role, and with it tabs and the ticket.
- Giving up a place and leaving the waitlist cannot be undone, so they ask first.

## Reading and deciding

Account has an Applications row for `applications:review` or `applications:decide`. It opens one page
(`ApplicationsScreen`) with a tab and its count for each list; `visibleApplicationWorkspaces` says which lists a person
sees (H57). A menu changes the form when there is more than one. An application also opens from the page of its applicant
(`PersonApplications`), in the scanner and in the public profile.

- The detail stands on `PersonHeroPage`, like the staff page of a person. Its bottom bar has the decisions of the moment
  and the header menu has the rest. The arrows move through the list it was opened from (`lib/application-queue.ts`).
- `photo_url` is null for a reader who may not open that photo (#934); the row then shows the mascot.
- `applicationDecisions` in `@hackos/shared/application-workflow` says what can be done from each state, for the web and the
  phone. Two of them are only on the web: returning to draft, which has options, and changing whether a rejection can be
  sent again.
- Accept, reject and waitlist are internal until they are sent, so they apply at once. What emails the person, takes their
  place or answers for them asks first (H14, H15).
- Revoking takes the place away and sends the rejection. Declining for the person records that they cannot come, from an
  accepted or a confirmed place, and sends nothing; it needs `applications:confirm-override` (H15).
- The score and the notes save themselves (`lib/use-my-review.ts`), one save after another and also on leaving, with
  `applications:review` (H13).
- Answers left blank are shown, and so is whether a file may be shared with sponsors (H56). The fields the form hides from
  review stay hidden until "Show all details".
- Files open only for the owner and `applications:review`, as the API decides.
- The lists are never kept on the phone: they hold other people's data.

`DynamicForm` with `readOnly` draws the answers of both sides; `review` adds what only staff need.
