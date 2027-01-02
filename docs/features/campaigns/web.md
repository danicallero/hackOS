# Campaigns on the web (#1420)

What the screens in `apps/web/src/app/(app)/campaigns/` do. The model, the API and the permissions are in
[Campaigns](../campaigns.md).

## The words

The section is **Emails and social**, and people create an **email** or a **post**. The image of a post is a
**design**, made from the post itself. A **template** is always one kept in the section's Templates; what a
design is built on is its **base design**. The code and the API say `delivery` for an email or a post, `piece`
for a design and `campaign` for what holds them with their files. None of those three reaches the interface:
each email or post brings its own campaign, which nobody has to name, choose or open.

## The section

Programme → Emails and social (`/campaigns`) opens with `campaigns:read` and has four views:

- **Calendar** (the first one): every email and post on the day it goes out, went out or is
  [planned for](./planning.md), on the event's clock, and beside it what has no date yet. Each has the symbol of
  its network, or an envelope. One that is only planned has a dashed edge, and a draft says nothing else. One that
  goes out by itself, or already did, says its time, unless something went wrong: then it says what, in words, and
  goes first in its day. A day shows three and folds the rest behind "N more", which opens in place so they can
  still be dragged. It
  opens on the month this week ends in, so the last days of a month already show what comes next. A failure
  keeps its day until somebody changes it. Where the seven columns leave no room for a
  name, on a phone or on a tablet with the sidebar open, the same days are read as a list.
- **List** (`?view=list`): all of them in a table, the latest change first, with a search by name and filters by
  type and state. What is archived is behind the state filter, templates included, to restore it. The old
  `?view=active` and `?view=archived` open it.
- **Designs** (`?view=designs`): the designs of every post, to open, archive or delete them.
- **Templates** (`?view=templates`): the emails, posts and designs to start from, to change, archive or delete them, and
  the ready-made ones the edition does not have yet.

**Dragging** changes the planned day: from "No date yet" to a day, between days, and back. It is for a mouse or
a pen, because a finger scrolls; **Planned day** in the properties of each one does the same by keyboard and on a
phone. It can be undone. What is approved to go out at a time, or already left, does not move: its time is
changed in its own page. A day that is over takes nothing.

**Create** (`create-dialog.tsx`) is the only way to make anything. It opens from the button, or from the free space
of a day, which becomes the planned day. On the left is what to start from: nothing, the place reminder or
a template. On the right is what it has, as it will arrive, before creating it. A template with
several says so, and creates them all as drafts. There is no name to fill in: until somebody writes one, it takes
the first subject or the first line it is saved with (`nameFrom`). **Save as template**, in an email or a post, keeps a
copy of what is saved.

A template has the same page and editors, and nothing in it offers to approve, schedule or send.

**Delete** always asks first (`delete-modal.tsx`), in the lists and in the page of each one. A draft is deleted; an
approved email or post is canceled, and can then be deleted. In a template it deletes all of it. If something uses a
design or a file, the answer offers to archive it.

`campaigns:write` adds Create, dragging, the edits in place, Archive, Restore and Delete. If someone archives one while
another person edits it, the save is refused, the text stays in the editor and Restore appears so it can be saved.

Changes made in another browser appear when the page is opened again.

`/campaigns/:id` has the **files** of an email or a post, its designs first and then what is ready to use. It opens
from **See files** in the properties.

## Ready to use

24 files a page, newest first, active ones unless the filter says otherwise. Search and
filters (status, type, origin) run in the API. A file opens in a panel with a larger
preview and its details: for a generated one, the piece, version, language and format.

- **Previews are the files themselves**, because there are no thumbnails. In the grid an
  image loads when it is about to be seen and a video reads only its start and its index,
  a few MB at most. The panel plays the video by ranges. Making small versions on upload
  is the next step if campaigns grow to hundreds of large images.
- **A preview that fails says why.** `<img>` and `<video>` hide the answer, so the web asks
  again and shows the reason, for example `campaign_name_not_public`. A temporary failure
  offers Retry.
- **Uploads** go one at a time, with progress and cancel (`src/hooks/use-transfers.ts`). Type and size
  are checked before sending. Canceling one reads the list again, because it can be stored already.
- **Transfers belong to the page**, uploads and downloads alike: they stop, after a warning, when the person
  leaves it.
- **Selection** lasts across pages. One file is downloaded as it is, several as
  a ZIP. The browser keeps the ZIP until it is complete, so it can be canceled and a
  refusal can name the files at fault.

## The image of a post

**Add image or video**, in the post, offers the files of the campaign, **Upload** and, for `campaigns:render`,
**Create design**. An uploaded file goes into the post at once. Create design saves what is written in the post,
asks what to start from and opens the design with `?post=<id>`, in the language and the format of the post.

`create-design-panel.tsx` has the starts in a list (blank, the designs of the edition's templates and the ready-made
ones, by when they are usually posted: before, during or after the event) and beside it the chosen one, drawn in the language and format of the post. On a phone the list is a `Select`
over the drawing. A ready-made one opens with what hackOS knows already (`GET /api/campaigns/templates/:templateId/start`):
the dates, the venue and the hours of the edition, or the days left until it on the planned day of the post. An activity,
a meal, a day of the schedule and a winner also have **About**, with what is public in the schedule or in the results.
Information, notice and photo have there the posts that are written every year: what to bring, what we provide, how to
get there, the showers, closed applications, a room change, the thanks and a giveaway. Their texts are in
`campaignStart` of `packages/shared/locales/*/email.json`; the hours are left for the author.
A day with more than six activities comes in parts, one post each. The design is created
with those same texts. What is still an example in the drawing is not written in it, and the panel says so.

There the main action is **Use in the post** (`use-in-post.tsx`): it saves the design, asks for the one file
the post needs (`postFileShape`), waits for it, adds it to the post as it is by then and goes back. A field that is
missing is marked, and nothing changes in the post if the file fails. It is only there while the post is a draft.
An email has no such shortcut: its images are inserted in its text.

## Editor of a design

`/campaigns/:id/pieces/:pieceId` has a form per language and, below it, the files of the
piece. The form comes from `packages/shared/src/campaign-templates.ts`: a new template needs
no page. It needs its names in the three languages (`campaignTemplate_`, `campaignField_`,
`campaignImage_` and `campaignValue_` in `web.json`), and typecheck fails in
`campaign-template-copy.ts` until they exist. The form follows the order the template declares,
with the required ones first; a field named after another one, as `item1Detail` after `item1`,
comes right after it.

- **The preview** draws what is being written, saved or not, in the format chosen, 0.8 s after the
  last key. It is the moment of the image; the video is only seen in its file. While something
  required is missing the last one stays, faded. A name that its owner does not share can be
  previewed, because the page only shows what its author typed, but not made into a file (H18). A
  result that is not public yet can be both, and approving it asks first (H60).
- **Saving is not rendering.** A text over its limit, or a required one that is missing, can
  be saved. When a render is refused, each problem appears in its language, beside its field.
- **What was written is never lost.** The page only takes a newer version by itself when
  nothing was changed. After a `campaign_piece_changed` it offers to save one's own version
  on top, to read the other one, or to discard one's own. After an archive it offers Restore, and
  after a `campaign_template_changed`, to save with the new template version.
- **Removing a language** happens at once, with Undo. The Undo goes away when the language is
  added again or the form starts from another version.
- **History** only reads. Starting from an old version loads it in the form, unsaved.
- **Images** are the campaign's active, uploaded ones, or one uploaded there. They are read
  through the API and shown from memory, because `<img>` cannot send the viewed edition.
  An upload is canceled when another image is chosen, its language is removed or the form
  starts from another version, so it never replaces a later choice.
- **Files** follow `campaign.render.changed` and are read again after a reconnection. They
  are made from the saved version, so unsaved changes have to be saved first. Asking and
  canceling need `campaigns:render`; downloading only needs `campaigns:read`.

### A piece laid out by hand

A piece starts from "Diseño libre", from a ready-made template, or from a piece kept in a campaign
template. The first one has a canvas instead of a form (`[pieceId]/design/`), over the
[design of its version](./designs.md).

- **The canvas is the drawing of the render worker**, in an iframe. Moving a layer moves that drawing's own
  element, so there is no second renderer to keep in step. Over it there is one button per layer.
  Without the worker the layers show as dashed boxes, which can still be moved.
- **Pointer**: drag, eight handles, and lines that pull from 6 px of the screen, whatever the zoom: the
  edges and middle of the piece, its margins and the other layers. Ctrl or ⌘ turns them off. Shift keeps
  the line or the proportions, Alt resizes from the middle, Escape cancels. A drawing always keeps its
  proportions.
- **Keyboard**: arrows move 1, with Shift 10. Delete removes. ⌘Z and ⇧⌘Z undo and redo, and a run of arrows
  is one step. The fields of the panel do all the pointer does.
- **Changing the background** takes with it what is right on it: a dark text becomes light, a logo
  changes to its other version when the edition has it, and Emilia takes the new ground. What is locked
  or over a shape or an image stays.
- **In another format** a change gives that layer its own place there, which can be made automatic again.
- **On a phone** the piece is seen and its texts and images change; it is not laid out.

## Editor of an email

`/campaigns/:id/deliveries/:deliveryId` has a form per language, the images that all of them
share and the preview. Under it goes who
receives it. Saves send only the languages the person changed, and the audience if they changed
it, so saving over someone else's edit keeps what only the other person wrote. Of the images, it
only adds and removes the ones that person did (`rebaseDraft`), and one that a language still
shows stays.

- **What was written is never lost**, as in a piece. A `campaign_delivery_changed` where only the
  approval or the name changed just asks to save again. A canceled email cannot be saved, so
  its text goes to a new one.
- **An email nobody is writing is read as it arrives**: subject, preview text and the rendered email, without its
  source, its format or its files, unless one of those stops it.
- **An approved email is locked** until Edit, which first says that saving removes the approval.
  Approve sends the `revision` on screen and waits until everything is saved.
- **Images** are the campaign's active PNG and JPEG, uploaded or generated. Inserting one asks for
  its description, writes the `asset:<id>` and attaches the file. One that a language shows cannot be
  removed.
- **Removing a language**, here and in a piece, can be undone from its toast, until the text starts
  again or the editor is left.
- **Problems** appear in their language, beside their field, until that field is written again.
  `result_not_public` does not stop the approval: the API answers `campaign_result_not_public` and
  the editor asks before approving it anyway (H60).
- **The preview is the API's own HTML**, in a frame with an empty `sandbox`: no scripts, no
  session and links that go nowhere. It follows the text after a 2.5 second pause, under the
  API's 30 a minute. The frame cannot read the images of a draft nor the event's font, so the
  web reads them and writes them in the page.
- **Dark** shows the email's own dark colors, by replacing its two `color-scheme` rules
  (`campaign-email-page.ts`). It does not imitate mail apps that change the colors by themselves.

## Sending from the web

- **Recipients** are part of the draft of the email. A group without values, or an audience that
  only excludes, stays on screen and cannot be saved. The page shows the ranges of
  `audience/count` two seconds after the last change.
- **Also send to people who don't accept promotional email** makes it an email
  [about the event](./email-audience.md#consent-h51). It starts off. With it on, a group of past editions
  in "Include" has to go before saving.
- **Place reminder**, when creating an email, makes one that is already written and has its
  recipients. Only for `applications:review`.
- **Past editions** are a second list in the groups by attendee type and by accreditation, only for
  `campaigns:past-editions` and when there is one. Whoever cannot use them sees the ones somebody else
  chose, to take them away. The approved email names them, and so does the review before sending.
- **Send test** uses what is saved and says so when there is something unsaved. It starts with the
  person's own address, and names the addresses that the API refuses by position.
- **Review and send** appears for `campaigns:send` once the email is approved and nobody is editing
  it. The button says the exact number, and that number is what it sends as `recipients`. If the API
  answers that it changed, the list is read again and the person confirms the new one.
- **After it starts** the email only reads, and its counts are read every 5 seconds until nobody
  waits. Sending the same thing again starts from a copy, which keeps the audience. If the API no
  longer accepts that audience, the copy keeps the text and says that it has no recipients. When it
  only refuses some people added by hand, the copy leaves those out and says how many.
- **Schedule** asks for the day and time on the event's clock and confirms the number in the same way. It starts on
  the planned day at 10:00, and keeps the names folded: the choice is the time.
  Until its time the email only reads, the page and the list say when it goes out, and whoever has
  `campaigns:send` can change the time or cancel the schedule. When the time comes the page reads the
  delivery again. If it did not go out, the list says so and the page says why, until somebody
  approves the email again. A time that a clock change skips or repeats says when it goes out before
  it is confirmed, and one that cannot be read is never sent.
- **Results** show what the mail service reported about the accepted messages. Without reports the
  page says so instead of showing zeros.

## Editor of a social post

The same page, with the same rules about what is never lost, the approval and the problems. An
email and a post share them (`use-revision-draft.ts`, `use-delivery-actions.ts`,
`delivery-notice.tsx`), and `DELIVERY_COPY` has what each one calls them.

- **The account comes first**, because the network decides the formats, the length of the text and
  what can go with it. Changing it keeps the text. Without the provider a post that already has its
  account can be written, approved and copied, but a new one cannot start. If only one of the services
  fails, the page says which networks are missing and offers the rest.
- **Problems appear while writing.** The page runs `campaignPostProblems`, the same function as the
  API, over what is on screen. Only what the API alone knows comes from the saved post: the state of
  the account, and files that are archived or not public.
- **Files** are the campaign's active ones, in the order they go out. New ones are uploaded in Files.
- **Company approval** lists the companies asked, with what each one answered. Asking needs the changes to be
  saved, because the company sees what is saved.
- **Publishing** shows the exact post again and the button names the network. While it is on its way the
  page reads it again every 5 seconds, or every 20 once the provider has it or while it is in doubt.
  One that was to go out at once and still waits, because the provider does not answer, can be held
  back.
- **In doubt**, the page asks what the person sees on the network. Saying that it is not there first
  explains what can happen, and sends that `risk` back. If the risk changed meanwhile, the page
  explains the new one and asks again.
