# Statistics dashboard (H27)

`/logistics/stats` shows totals and charts, never people. This document says what each view counts, who sees each panel
and what must stay private. Routes: `/api/statistics/scopes`, `/query` and `/access`, and the CSV
`/api/exports/statistics.csv`, which uses the same query.

## Three views

The screen opens on the one for the moment of the event.

| View | Shows | Covers |
|---|---|---|
| Before | Applications: headline figures, over time, by hour and weekday, shirt sizes, diets and the questions of the form | The applications and roles chosen |
| During | Live totals, flow by hour, accredited by role, meals and scans | The whole event |
| After | From confirmed to attended, attendance rate, hours on site, meals and attendance by activity | The whole event, except confirmed, which comes from the applications chosen |

Without `logistics:stats` only Before is shown.

During and After read `GET /api/logistics/stats`. Its `hourly` series are in UTC hours, which the client turns into local ones.

Each meal and activity has its own page. **Coverage divides people by people:** the attendees who are still inside, out of those inside
now. Attendees who left are not subtracted. Presence is always an estimate, and it says so.

Sponsor meals (#933) add planned next to served. The CSV with names and diets needs `meal-plans:export`, and each download is audited. See
[catering and RSVP](./catering-rsvp.md).

## Scopes and panels

A scope is `application:<id>` or `role:<id>`. Several can be chosen at once: diets and shirt sizes count once a person who is in two of
them. A median cannot be worked out from other medians, so with several scopes there is none.

`apps/api/src/lib/statistics-catalog.ts` lists the panels and the scopes each one accepts. Roles only have shirt sizes and diets.

**Questions.** A question of the form appears only if its editor turns on its statistics (`statistics.enabled`). New questions are never
published by themselves. Options nobody chose appear with zero.

**Which people.** The filter of each application chooses confirmed, accepted without sending or accepted. Without it, confirmed; with an empty
list, every submitted one. Drafts never count. It changes the questions, sizes and diets, but not the states, the confirmations or the
time series, which always show every submitted application. `participant_filter`, in singular, is for older clients.

Test accounts and removed accounts never count.

## Who sees each panel

| Who | Sees |
|---|---|
| `statistics:manage` | Every panel, and sets the exceptions |
| `logistics:stats` | Every panel, except those denied to their role |
| Any role with a panel allowed | Only that panel, without any other access |

The exceptions are stored by role, scope and panel (`statistics_scope_panel_role_access`). The highest role with an exception wins, as with
capabilities (H8). The API checks each scope and panel in every request, also for the CSV. What the browser hides or the layout stored in
`users.ui_prefs` grants nothing.

## Privacy

- The browser and the CSV only receive totals. Answers and people never leave the API.
- Age and level of study are worked out in the server, on the date of the event, and the birth date is never returned.
- Cities are placed on the globe with a list inside the app (`apps/web/src/lib/city-geocode.ts`). No answer is sent to another service.

## Cities

A city question opens as a globe. The other charts leave out the towns with only one person, and say how many, because a long tail hides the
rest; the globe shows them all.

A city is looked for in its country, first in its region. If it is not in the list, it takes the capital of its Spanish province, the largest town
of its region or the capital of its country. Without a known country it is counted as not placed.
`apps/web/scripts/build-city-data.mjs` rebuilds the list. It also adds the municipalities of Galicia, Catalonia and the Basque Country from 1,000
people, because GeoNames has many of them without population.

## Editions

Everything follows the edition being viewed: its forms, and the people with the role in that edition. The numbers of a closed edition can be read, but
the access to its panels cannot be changed.
