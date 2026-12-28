# Logistics, web

Event-day scanning and registration (accreditation, door passes, meals,
activities; H22–H26) happen in the mobile app, which reads RFID and QR and queues
offline ([mobile.md](../mobile/README.md)). The web Logistics screens are for reading the
state of the event and repairing what went wrong.

## Screens

| Route | Shows | Corrects | Capability |
|---|---|---|---|
| `/logistics/presence?tab=overview` | Accredited and present counts; one "to review" list (duplicate entry, session without signals, pending account removal); healthy open sessions | Exit of a person waiting for account removal | `accredit:scan`, `presence:scan` or `logistics:stats` (each block by its own) |
| `/logistics/presence?tab=people\|hours\|certificates` | Roster, attendance hours, certificates | Through the person record | any of `accredit:scan`, `presence:scan`, `logistics:stats`, `presence:manage` |
| `/logistics/presence/:userId` | One person's state, badge and facts, and their presence signals as a table; help desk checkpoints (H66) are read-only | Assign or replace a badge by typing its code, or remove it (`accredit:scan`); add, edit or delete door passes and activity scans (`presence:scan`) | as above |
| `/logistics/activities` | One table of records, people and repeats per meal and activity; export | Through the person record | `activity:scan` or `logistics:stats`; export `exports:run` |
| `/logistics/rsvps` | RSVP answers and diets ([catering-rsvp.md](../features/catering-rsvp.md#rsvp-and-diets-page)) | | `logistics:stats` or `meal-plans:export` |
| `/logistics/stats` | Statistics dashboards ([statistics-dashboard.md](../features/statistics-dashboard.md)) | | `logistics:stats`, `statistics:manage` |

`/logistics` redirects to the first screen the operator can open;
`/logistics/accreditation` and `/logistics/meals` redirect old bookmarks.

The sidebar has four entries: Accreditations (Overview, People, Hours,
Certificates), Activities, RSVP and diets, and Statistics.
Listings assume more than 1000 attendees: the roster is paged and searched by
the API, and the other person lists are searchable and paged.

## Split with mobile

| Task | Mobile | Web |
|---|---|---|
| Scan a ticket, badge or RFID tag | yes | no |
| Assign or replace a badge | camera, RFID or typing | typing the code on a person's record |
| Door entry or exit at the moment | yes | no; a past pass can be added to the timeline |
| Meal and activity check-in, repeat decision, offline queue | yes | no |
| Remove a badge | yes | yes |
| Edit or delete a presence signal | yes | yes |
| Find duplicated entries and stale sessions across people | no | yes |
| Record the exit of a person waiting for account removal | no | yes |

The person-waiting-for-removal row carries no identity, so the exit is recorded
from the badge they hand back: the web looks the badge up and only accepts one
whose account is pending removal.

## Statistics (H27)

`/logistics/stats` shows one phase (before, during, after) and one topic at a time.

- **During:** accredited (of expected), estimated inside (of accredited), meals
  served and submitted projects, then People (per role, and the hourly flow),
  Meals (who has eaten, who is inside and has not, planned headcount),
  Activities and Projects. The project flow leaves mandatory challenges out,
  since every project is in them; a project can count in several challenges.
- **After:** summary figures, then People, Meals and activities, and Team (the
  scan ranking). Hours per person are listed under Acreditaciones; the CSV
  export is on this view too.

