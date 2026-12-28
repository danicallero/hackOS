# API: applications

Forms, the applicant's answers, review, decisions and confirmation (H11-H15, H27). Part of the
[API reference](README.md). Two applications by the same person are in
[duplicates](../features/duplicate-applications.md), and the catalogs behind the questions in
[question libraries](../features/form-libraries.md).

## States

| State | The applicant sees | How it leaves |
|---|---|---|
| `draft` | Draft | Submitting. When the window closes it is still a draft |
| `review` | In review | A decision |
| `accepted_internal`, `rejected_internal`, `waitlist_internal` | **In review** | Sending the decision, or undoing it |
| `accepted` | Place offered | Confirming, declining or expiring |
| `waitlist` | On the waitlist | A decision, or leaving it |
| `confirmed` | Confirmed | Declining, or staff returning it |
| `rejected`, `declined`, `expired` | The same | Staff |

The `_internal` states are decisions that were not sent. No answer to the applicant can reveal them.

**A place counts from `accepted_internal`**, with the form locked, so two reviewers cannot give away the
last one. The waitlist takes no place. Confirming does not check the capacity again.

## Forms (H11)

- Each save creates a version that never changes (`application_form_versions`). An answer is always read
  with its own version, also once the form has closed.
- Renaming the key of a question copies the stored answers and the consent to share them with sponsors, as
  long as the type is the same. Old versions keep the old key.
- A question is in a section (`section_key`), or loose behind one (`after_section_key`), never both. Loose
  ones without a section come first.
- The platform adds the shirt size and the diet, with the section `__logistics__`. They go last unless the
  form places that key in `sections`.
- Deleting a form deletes its answers and reviews. **The roles it gave stay**: the dialog lists them
  (`roles_kept_on_delete`), and taking them away is done by hand.

## Applying (H12)

- A draft can be written, and files uploaded, without a verified email. Submitting needs it.
- The owner can delete a draft that was never submitted, also after the form closes. One that staff
  returned cannot be deleted (`can_delete_draft`).
- Files always pass through the API, which checks who asks. There are no public links.
- Cities are stored with a single spelling, whatever language they come in (`@hackos/shared/places`): the
  country in Spanish, and each Spanish region and province once.

**Outside the window** only these can submit:

| Case | Where |
|---|---|
| A participant invited by email | Any form |
| A late permit (`/api/applications/:id/late-grants`) | That form. It can expire and can accept directly. It is used up on submitting |
| A reusable participant link | The form of the link: it gives that same permit, without expiry and with review |
| A draft that staff returned with permission to resubmit | That form |

None of them goes to the waitlist. An invited participant also skips the review: submitting confirms the
place.

## Waitlist (H75)

Staff turn it on by hand (`waitlist_enabled`), and from then on applying means joining it. A closed window
still closes the form.

- Submitting needs `waitlist_ack: true`, because the applicant has to know that there is no place. Without
  it the answer is `409 waitlist_required`.
- Leaving it ends as `declined`, with `waitlist_withdrawn_at`. The statistics use that to tell it apart
  from someone who gave up a place.

## Review (H13)

`GET /api/applications/:id/responses` returns every answer, or a page with its `total` if it gets
`limit` (up to 200). `/responses/counts` and `/responses/ids` use the same filters, for the figures and to
select them all.

- A reviewer reads only their own notes. `applications:manage` reads everybody's.
- `review_hidden_fields` lists the questions that start hidden, such as the ones that could bias. Showing
  them is one click: it guides, it does not protect.
- Correcting an answer needs `applications:edit-response`. The audit keeps which questions changed, never
  the text ([audit trail](./audit-trail.md#editing-many-times)).

## Decisions (H14)

1. A decision is saved without telling anyone, in the active wave or in the one of `wave`.
2. It can be changed or undone, and its reason edited, until it is sent.
3. Sending processes the wave chosen, the active one by default. Accepted ones go unless they are left
   out; rejected and waitlisted ones only if asked (`include_rejected`, `include_waitlisted`).

**Waves** split the decisions of a form in several rounds.

- Each response is checked again, locked, before it is sent.
- When a wave has nothing left, the latest one with something pending becomes active, or a new one starts.
- Changing a decision keeps it in its wave. It can be moved to another that has something pending, or to
  the active one.

**Returning as a draft.** Both ways keep the earlier rejections, with who and why, for the next reviewer:

| | When the applicant knows | Options |
|---|---|---|
| Return to draft | At once | Submitting after the window closes, and accepting directly |
| Reject and allow resubmission (`return_to_draft`) | When it is sent, with the reason | It can always be submitted after the window closes |

Returning a confirmed place takes back the roles that the form gave and stops the ticket, unless it is
accepted directly on resubmitting.

## Confirming a place (H15)

- The link of the email opens a page and does nothing by itself. Its token is in the fragment (`#`), so it
  reaches no server log.
- **Confirming needs the session of the owner**, besides the token. Declining by email only needs its
  token.
- The API checks the token, its use, its expiry, the owner and their current email with everything locked.
  A used link answers `confirmation_used`.
- Confirming gives the roles of the form. The ticket and the Wallet pass only exist if one of them has
  access to the event.
- After confirming, the owner can still decline from their account.
- Staff can confirm or decline for someone with `applications:confirm-override`.
- Places that nobody confirms in time [expire by themselves](./background-workers.md#repeating-jobs).

Every state change locks the roles, the account and the response in that order.
