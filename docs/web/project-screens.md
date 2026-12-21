# Project, gallery and challenge screens

Part of the [web conventions](../../apps/web/README.md).

## Native projects (H16–H21, H60)

Projects have one draft-to-submitted lifecycle and one team roster. Participant
routes are `/my-project` and `/my-project/:id`; the common single-project case
opens its editor directly, with the list available through the back link.
Draft responses autosave with optimistic server revisions. In-flight responses
never overwrite newer edits; conflicts retain local answers and stop autosave.
Required fields block submission, not draft persistence. Submitted projects
remain editable until the server closes editing; resubmission snapshots answers.

The project form editor (`/projects/settings?tab=form`, behind the Projects gear; `/projects/form` redirects there) reuses the applications `QuestionsCard`, `TemplateField` and
section model. `saveDefinition` supplies the project persistence endpoint and
skips application-specific reserved-key nudges. `TemplateFieldControl` and
`FileUploadField` accept the project-scoped upload path. Staff and participants
share `ProjectEditor`, with server authorization retained for every mutation.

Project phase controls belong to the Event category's common form, save footer
and dirty guard. Dates use the event time zone. Gallery routes `/gallery` and
`/gallery/:id` render on the server with metadata, forward the audience session
and use no-store reads; authenticated content and unrevealed results must never
enter a shared rendering cache. Published winners are read independently of the
private challenge editor: the gallery, public challenge details and the live TV
mode consume the published projection only. Live TV switches to a paged winner
wall once results are visible, retaining fullscreen announcement priority. Member photos use separate public-gallery
consent, independent of scan-profile sharing. Only API-authorized image URLs
reach gallery content or social metadata.

## Reading, inspection and creation

Project reading routes reuse `ProjectRecord` and `ProjectRecordHeader`
(`components/projects/project-overview.tsx`: answers, team, challenges and queue state);
judging embeds its `ProjectAnswers` content. Staff inspection opens in reading
mode; new empty participant drafts begin editing. `CreateProjectPanel` collects
a team and dynamic answers for administrative creation, independently of personal
project creation. See [project access and lifecycle](../projects.md#unified-inspection-and-administration-h18h21).

## Gallery and challenge records

Gallery has a route-level loading boundary (`SkeletonCardGrid` in the catalogue's `GALLERY_GRID`). Gallery/challenge
URLs live in the same app route group as My projects; the shared shell persists across
sibling navigation while still exposing anonymous record views. My projects loads
initial records on the server and keeps client reads for invitation mutation refreshes.

Gallery records give the project name page-title emphasis with a contextual back-to-
gallery action. The sidebar leads with team avatars, then challenge links as aligned
rows; external project fields use their human label rather than a raw URL as the CTA.

Challenge records put the challenge title and sponsor identity before all content,
with a header back action. Description/criteria occupy the main column; published
winners and prizes occupy the supporting column. Winners use ranked status and the
shared project action, never a raw list above the challenge identity.
