# Question libraries and shared catalogs (H11, H16, H53)

A question of type `library` in an application or project form has its own list of values,
such as technologies. People pick from it and add missing values. This document covers those
lists, and the merging and duplicate suggestions they share with universities, degrees and
help desk categories.

Code: `apps/api/src/modules/form-libraries/`, `apps/api/src/lib/catalog-merge.ts` and
`apps/api/src/lib/catalog-duplicates.ts`.

## Ownership

The library belongs to the question. Its `library_id` is assigned when the form is saved, and
its values are edited in the question editor, not in the general Libraries. Duplicating a
question starts an empty library. Changing the question's label or key keeps it.

## Answers and proposals

- Answers store the names, so a submitted response can still be read after a value or the
  whole library is gone.
- `POST /api/form-libraries/:id/proposals` adds a value of up to 200 characters. Two names
  that only differ in case or spaces are the same value, and concurrent proposals of one end
  in a single row. There is no limit on how many a person adds or picks.
- Submitting a form and saving a project check the picks against the live library. If the
  library was removed, its question is left out of drafts and of that check, so a required
  one cannot block a draft.

## Editing the values

`GET` and `POST …/libraries/:id/manage`, under `/api/projects/form` (project editing) or
`/api/applications/:applicationId` (application management), list the values with their
`usage` and change them. Renames, deletions and a merge go in one request and one
transaction, with one audit row.

- Deleting a value removes it from drafts and from the projects of editions that are not
  closed. Submitted responses, submission snapshots and closed editions keep the name.
- The web saves the values apart from the form. Save them first; leaving with unsaved names
  asks for confirmation.

### Removing a library

Removing the question or changing its type deletes the library and its values. The form save
must list it in `library_deletions`, or the API answers 409, so a stale client cannot destroy
it unnoticed. The editor asks for confirmation first. The answers of drafts and of projects
in editions that are not closed lose that key; stored form versions and submitted answers
keep it.

## Merging values

Universities, degrees (H12), help desk categories (H61) and question libraries share one
flow, `MergeDialog` (`/design-system?view=merge-dialog`): pick two or more rows and Merge, or
"Merge with…" on one row. The person chooses which value stays; the most used comes chosen.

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
libraries take `merge: { sourceIds, targetId }` in `manage`. Each merge runs in one
transaction, locks the values and then the answers by id, writes one audit row and accepts
an idempotency key. `library_merge_target_selected` (400) means that the value that stays is
among the sources, and `library_value_not_found` (404) that one was deleted or merged
meanwhile. Neither changes anything.

## Suggested duplicates

The same libraries suggest which values look like the same one (#1866). A line above the
values says how many groups there are, and Review opens `MergeDialog` with each. A value can
be taken out of the group before merging, and "Not duplicates" stops suggesting it. Nothing
merges by itself.

`GET <library>/duplicates` returns `groups` of ids and `POST <library>/duplicates/dismiss`
takes `{ ids }`, where `<library>` is `/api/universities`, `/api/degrees`,
`/api/helpdesk/topics` or the `manage` path of a question. Both need the capability that
merges in that library.

| Two names look the same when | Example |
| --- | --- |
| They have the same words, whatever the accents, case, order, spaces and joining words | "Node.js", "NodeJS"; "Grado en Física", "Física" |
| A word is shortened: with a dot, or with three letters or more in a name of several words | "Univ. da Coruña", "Ing Informática" |
| A word of six letters or more has one letter added, missing, changed or swapped, or is the plural | "Universidade da Cruña" |
| One is the initials of the other, with or without its joining words | "UDC"; "USC" |

The first letter of a word, its numbers and symbols such as `+` and `#` always count, so
"Valencia" and "Palencia", or "C" and "C++", are never suggested. Initials that can stand for
several names are suggested once with each.

A dismissal counts for every organizer. It is stored as pairs in
`library_duplicate_dismissals`: no group contains two values that someone said are different,
but a new value can still be suggested with either. A value that is deleted or merged takes
its pairs with it. Dismissing one that no longer exists answers 404
`library_value_not_found`.
