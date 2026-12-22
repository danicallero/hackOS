# Application review and judging (H13, H14, H36)

Part of the [web conventions](../../apps/web/README.md).

## Applicant form (H12)

`/my-applications/:id` shows each form section under its own title, with an index
beside it (from `lg`) that counts answered required questions and flags sections
with errors. Questions run in one column (`--page-width-form`). Save draft and
Submit stay in view at the bottom, under a line that fills as required questions
are answered. Submitting plays `Celebration` once. After submitting, the same sections and index show the answers as
text. Every state except under review (draft, offered, confirmed, waitlisted,
rejected, given up, expired) opens with `OutcomePanel`.

The progress row has three steps: Application, Review and Place
(`applicantTimeline`). The current step is the one still waiting on someone. A
rejection ends at Review; a place given up or expired ends at Place.

Shirt size and dietary questions form the Logistics section. It comes last unless
the organizer moves it in the form builder, by drag or its menu, for example
before a legal section. The builder places it but does not edit its questions.

## Application review layout (H13/H14)

The modal keeps candidate navigation beside the close button on mobile. At
360 px and below, identity starts underneath those controls. Mobile names stay
on one line with ellipsis; the full title remains accessible. Its
action row measures the available space after application state. It renders
only authorized actions and shows decision, edit/save, copy-link and Export
answers directly when they fit;
More actions contains only the commands that overflow. Resizing or changing
permissions recalculates the row without reducing touch targets. The list's
Export action retains its visible mobile label and existing data/attachment menu.

The scrolling score row shows the average, followed by the Reviewed by you
indicator when present. On mobile, permitted review access aligns to the right.
This row scrolls away with the answers rather than covering them with a
separate sticky band. Answer sections use open spacing and quiet
separators; the mobile review composer follows the same layout. Floating
review/file tools remain available on desktop.

## Application review selection and search (H13/H14)

The Responses search matches applicant names, email addresses and visible review
notes. The API returns only the caller's own review unless they hold
`applications:manage`; managers can search all returned reviewers' notes.
`applications:review` or `applications:decide` alone does not expose other
reviewers' notes. Aggregate scores remain visible to reviewers.

Users with `applications:decide` can select by average score using greater than,
less than or equal to a numeric threshold. This replaces the selection across
all pages of the current workspace and active filters/search. Comparisons use
the full average rather than its rounded display; unscored responses are excluded.
Selection alone does not apply a decision.

## Application review links and answer filters (H13/H14)

Review answers show field labels and values without applicant helper descriptions,
including during staff corrections. Degree names resolve by the current answer ID;
navigating between responses never retains another applicant’s degree label.

Opening a response in an application updates `?response=<numeric ID>`; closing
it removes that parameter. Reloads and external URL changes restore the selected
response independently of the local table filters. A response link without a tab
opens Review for reviewers. The modal's Copy response link action produces
`/applications/:id?tab=review|waitlist|outbox|sent&response=:responseId` based on the current
status, including when opened from a user profile. Links grant no access: existing
session and capability checks still apply, and a missing response shows an
unavailable state. Neither answer values nor personal information enter these URLs.

The existing Filters menu offers each configured non-upload question's observed
values, with translated option labels and resolved university/degree names.
Multiple choices within a question use OR; separate questions, status and name/email
search combine with AND. Multiselect/library answers match individual selections,
checkboxes retain false, and numeric answers retain zero. Shirt size and individual
dietary restrictions use current user logistics data; the general With dietary
restrictions filter includes either selected restrictions or nonblank dietary notes.
Filter values stay local and clear through the standard chips/reset action.

Review synchronization broadcasts only drafts seeded for the active response. Applying
a remote draft does not echo it back to other tabs or companion windows, and an
identical remote snapshot does not reload the response list. Arrow navigation
therefore retains each applicant’s score and notes without a request loop (H13).

## Docked file viewer

Application review's desktop file viewer uses `review-file-docking` and
`review-file-viewer` over the same dnd-kit sensors and shared `DragHandle`,
drop animation and reduced-motion hook used by Statistics. The dragged overlay
preserves the panel's measured dimensions; dock preview moves the adjacent
modal before drop, cancellation restores placement, and keyboard docking keeps
focus within the review. Empty file fields still retain their viewer slots.

## Collaborative judging saves (H36)

The live judging form saves locally edited fields; submission also includes
displayed defaults for unanswered non-text criteria. Untouched notes and
text answers do not require an editing lease or overwrite another judge's
answers. Unsaved text retains its lease on blur; saving refreshes the lease,
then releases fields that are no longer focused after their edits commit.
Edits made during a save remain pending for the next autosave. A failed save
keeps those edits and displays one inline error; Save draft or Submit review
retries it. Autosave resumes after another edit or a successful retry.
