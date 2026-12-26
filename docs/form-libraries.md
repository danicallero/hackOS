# Question-owned libraries (H11/H16/H53)

A `library` field in the dynamic application or project form owns an independent
catalog. Its opaque `library_id` is assigned transactionally when the form is
saved. The same question editor manages the catalog; it never appears in the
general event Libraries settings. Duplicating a question starts an independent,
empty library. Changing its label or key preserves ownership.

## Answers and proposals

Answers are arrays of catalog names. Keeping names in saved answers allows
submitted versions to remain readable after a catalog is retired. There is
no limit on how many values a participant may propose or select. Each name is
normalized for whitespace and bounded to 200 characters; equivalent names within
a catalog share a case-insensitive unique index. Proposal requests lock the
catalog row, making concurrent duplicate proposals converge on one entry.

Authenticated clients read `/api/form-libraries/:id` and propose via
`POST /api/form-libraries/:id/proposals`. Catalog entries respect the caller's
fixture boundary. The web uses the shared multi-select with inline creation;
the native client uses a searchable checklist with an add action. Saving project
answers and submitting either form validates live catalog selections. Historical
answers remain readable if their original library has since been removed. Retired
library questions are omitted from editable application drafts and submit-time
validation so a deleted required catalog cannot strand an existing draft.
Stored immutable form versions remain unchanged.

## Curation

The expanded question editor shows its values with their usage, editable names,
search and bulk selection. Save values submits all edited names together. Unsaved
catalog names are guarded when switching questions or navigating away; save the
values before saving the form definition. Merging or deleting other values keeps the
unsaved names. Selected values can be deleted or merged with the shared
[merge flow](#merging-values). Merge rewrites working answers and removes duplicates;
deletion removes the value from working answers. Submitted project snapshots,
submitted application responses and working project answers from closed editions
retain the original names.

`GET /api/projects/form/libraries/:id/manage` and
`GET /api/applications/:applicationId/libraries/:id/manage` list the values with
their `usage`; `POST` on the same paths curates them. The project ones require
project editing; the application ones require application management and verify
ownership by that application. Each batch locks the catalog and entries, updates
answers and writes one audit entry in the same transaction. Mutations use the
existing idempotency guard. No separate global catalog capability or general event
library configuration is introduced.

## Merging values

Universities, degrees (H12), help desk categories (H61) and question libraries share
one flow, `MergeDialog` (`/design-system?view=merge-dialog`): pick two or more rows and
Merge, or "Merge with…" on one row. The person chooses which value stays; the most used
comes chosen.

`usage` is what a merge moves away from a value, so the number in the dialog is the
number of answers that change:

| Library | Counted and moved | Left alone |
| --- | --- | --- |
| Universities, degrees | Each answer in a draft or submitted application response, in every edition. They store the id, so an answer left behind would lose its name | Issued exports and certificates |
| Question library of an application | Each pick in a draft | Submitted responses |
| Question library of the project form | Each pick in a project of an edition that is not closed | Submission snapshots, closed editions |
| Help desk categories | Helper profiles and requests, in every edition | |

An answer that already has the value that stays keeps it once.

`POST /api/universities/:id/merge`, `/api/degrees/:id/merge` and
`/api/helpdesk/topics/:id/merge` take `{ sourceIds }` and keep `:id`; the question
libraries take `merge: { sourceIds, targetId }` in `manage`. All of them run in one
transaction, lock the values and then the answers by id, write one audit entry and
accept an idempotency key. `library_merge_target_selected` (400) means that the value
that stays is among the sources; `library_value_not_found` (404) that one of them was
deleted or merged meanwhile. Neither changes anything.

## Suggested duplicates

The four libraries that merge also suggest which values look like the same one (#1866).
A line between the toolbar and the values says how many groups there are; Review opens
`MergeDialog` with each group. A value can be taken out of the group before merging, and
"Not duplicates" stops suggesting it. A suggestion never merges by itself.

`GET <library>/duplicates` returns `groups` of ids and `POST <library>/duplicates/dismiss`
takes `{ ids }`, where `<library>` is `/api/universities`, `/api/degrees`,
`/api/helpdesk/topics` or the `manage` path of a question. Both need the capability that
merges in that library (`registerDuplicateRoutes`, `apps/api/src/lib/catalog-duplicates.ts`).
The catalog and its dismissals are read once each and compared in memory
(`apps/api/src/lib/duplicate-names.ts`).

| Two names look the same when | Example |
| --- | --- |
| They have the same words, whatever the accents, case, order, spaces and joining words | "Node.js", "NodeJS"; "Grado en Física", "Física" |
| A word is shortened: with a dot, or with three letters or more in a name of several words | "Univ. da Coruña", "Ing Informática" |
| A word of six letters or more has one letter added, missing, changed or swapped, or is the plural | "Universidade da Cruña" |
| One is the initials of the other, with or without its joining words | "UDC"; "USC" |

The first letter of a word, its numbers and symbols such as `+` and `#` always count, so
"Valencia" and "Palencia", or "C" and "C++", are never suggested. Initials that can stand
for several names are suggested once with each of them.

A dismissal is shared by every organiser and audited (`duplicates_dismissed`). It is stored
as pairs in `library_duplicate_dismissals`: no group contains two values that someone said
are different, but a new value can still be suggested with either. Values that are deleted
or merged take their pairs with them (a trigger on each table). Dismissing a value that no
longer exists answers 404 `library_value_not_found` and changes nothing.

## Destructive lifecycle

Removing a saved library field, or changing its type, opens a destructive
confirmation explaining that saving will delete the entire catalog and its
values. The subsequent form save carries the confirmed UUIDs in
`library_deletions`. The server rejects unacknowledged catalog removal, so a
stale or alternative client cannot silently destroy it. Canceling the dialog
leaves the field intact; leaving without saving does not delete database rows.

Form saving locks the owner and synchronizes its libraries in the same transaction
as the immutable form version and audit. Removing a catalog clears its working
answer keys in writable editions and deletes its child
rows through `ON DELETE CASCADE`. Deleting an application also cascades its
catalogs and values. Historical JSON form versions and submission answers are
purposeful history, not live catalog rows. Migration `0307_field_libraries.sql`
adds the two owner/value tables; it does not seed questions or technologies.

The shared catalog read/proposal routes appear under `form-libraries` in
Swagger. Owner-scoped management routes stay grouped under applications or
projects. The generated `apps/api/db/schema.dbml` includes both catalog tables
and their cascading ownership relationships.
