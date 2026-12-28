# Duplicate applications

Some applicants create a second account to apply twice to the same form. Reviewers see
the likely pairs and either dismiss them or send a proposal, and the applicant decides. No
story covers this: it extends review (H13) and uses account removal (H54).

Code: `apps/api/src/modules/applications/duplicate-detection.ts` (scoring), `duplicates.ts`
(cases and answers) and `duplicates.routes.ts`. On the web, the reviewer's tab is
`applications/[id]/duplicates-tab.tsx` and the applicant's page is `/applications/duplicate`.

## Detection

`GET /api/applications/:id/duplicates` compares every pair of responses to the form each
time it is read; nothing is stored. Any status counts, among active accounts. A pair is
suggested with at least one signal:

| Signal | Rule |
|---|---|
| DNI | The same national ID, from the answer `dni` or from `users.dni`, ignoring case, spaces, dots and dashes, with at least 6 characters |
| Name | Names 85 % alike (Sørensen-Dice over pairs of letters), ignoring accents, punctuation and word order. A name of two words or more that is contained in the other counts as 90 % |
| Email | The part before the `@` 85 % alike, comparing letters only and without the `+tag`. It needs at least 4 letters. The domain is ignored |

A shared DNI goes first, then more signals, then the closest match. Pairs with an open or
dismissed case are not suggested again.

## Cases

`application_duplicate_cases` stores the decisions. A partial unique index allows one open
case per pair.

```text
suggested ──dismiss──▶ dismissed ──undo──▶ cancelled (suggested again)
    │
    ├──propose merge───▶ pending ──applicant: merge──────────▶ merged
    └──propose removal─▶    │     ──applicant: remove─────────▶ removed
                            │     ──applicant: keep separate──▶ kept_separate
                            └─────reviewer: withdraw──────────▶ cancelled
```

| Action | Needs | When |
|---|---|---|
| Dismiss, undo | `applications:review` | Always |
| Propose a merge, withdraw | `applications:edit-response`, because the proposal stores answers | Both responses are `draft` or `review` |
| Propose a removal | `applications:edit-response` | One response is already accepted (`accepted`, `confirmed` or `accepted_internal`) and so cannot be merged. Otherwise `duplicate_removal_not_applicable` |

- **Merge.** Each question takes the response the reviewer chose, or the one that has an
  answer. A file keeps its consent to share with sponsors. If either response was
  submitted, the date and status that stay must come from a submitted one.
- **Removal with one accepted.** The accepted response stays as it is, and the other
  account is the one offered for deletion.
- **Removal with both accepted.** Only with the same DNI. The applicant chooses which
  account to keep.

### What the applicant receives

Each owner gets an email with a link that works for 14 days. Only the token's SHA-256 is
stored.

- The email shows the recipient's own address and masks the other: about a third of the
  name and its last character, and also the domain when it is a personal one, because
  `me@firstlast.com` says who owns it.
- **Neither the email nor the page ever says that an application is accepted.**
  `accepted_internal` counts as accepted here, and that decision may not have been sent
  yet.

### Outdated proposals

A proposal keeps a fingerprint of both responses. If one changes, the reviewer sees it as
outdated and the applicant's answer is refused (`duplicate_merge_outdated`): withdraw it
and propose again. In a removal, the kept response only has to stay accepted, so confirming
attendance meanwhile is fine.

Closing a case deletes its copy of the answers. Audit rows hold response ids and field
names, never answers.

## The applicant's answer

`POST /api/applications/duplicate-merges/lookup` shows the case and
`POST /api/applications/duplicate-merges/decide` answers it. Both are public with the
token, limited to 30 requests a minute per address. The first answer from either link wins;
the second gets `duplicate_merge_closed`. Files of the other account are shown by name
only, because this person may not be able to download them.

**Merge**, keeping account K:

1. Copies the chosen files of the other account under K, since removal deletes every upload
   of the deleted account.
2. In one transaction, locking users, then the case, then the responses: writes the merged
   answers, date and status on K's response, copies a DNI answer to `users.dni`, deletes the
   other response with its reviews and closes the case. If the other account has event
   history it cannot be deleted (H54), and the answer is `duplicate_merge_needs_staff`.
3. Deletes the other account with the normal [account removal](./account-deletion.md), which
   retries its own cleanup. If it cannot start, the answer still succeeds and
   `applications-expirer` tries again. If the account was accredited meanwhile, it stops
   and audits `removal_refused` on the case.

K keeps its own profile and its reviews.

**Remove** does steps 2 and 3 without writing anything on the accepted response. It is
refused as outdated if the other response changed or the kept one is no longer accepted.

**Keep separate** closes the case, and the pair is not suggested again.
