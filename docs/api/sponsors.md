# API: sponsors and challenges

Part of the [API reference](../api-reference.md).

## sponsors (H43–H45, H58, H72, H74)

A person can represent several enterprises: `GET /api/enterprises/mine` returns `{ enterprises }`, every one the caller represents in the viewed edition (see [Sponsors](../sponsors.md#representatives-of-several-companies-h44-h68-h72)).

Enterprises (each with an optional public-logo `priority` — the only tier key, 1 first, e.g. 1 root / 2 admin / 3 user / 4 collaborators — and a `position` manual order inside one priority, set with `POST /api/enterprises/reorder`, which rejects ids of different priorities unless a target `priority` is sent, which moves them into that tier (drag and drop); ties keep that order, then creation order; `kind` (`sponsor`/`collaborator`) is only a label: `GET /api/public/sponsors` returns everything and `?kind=` filters; challenges are not tied to the kind), sponsor (rep) membership on an enterprise, and the
enterprise-invite-link flow that lets an org self-serve rep accounts without
staff creating each one by hand. Any invite (email-bound or reusable link) can also be
redeemed on a signed-in account with `POST /api/invites/link-account` instead of creating
one; an email-bound invite only links to the verified account holding that address, and the response's `enterpriseId` names the company a sponsor invite linked. Also owns the sponsor-only FAQ singleton
(`GET/PUT /api/sponsor-faq`, H58) — an ordered `items` array, each item either
a Q&A pair (`kind: 'qa'`) or a free-form text block (`kind: 'text'`), trilingual,
saved wholesale. The web editor can reorder items and preview the unsaved sponsor view; item bodies render Markdown and retain the authored order (same "admin-edited jsonb array" shape as
`challenges.prizes`/`judging_panel_criteria`). Readable by any linked sponsor
rep or a `sponsors:manage` admin, writable only by the latter; access is a
"sponsor-portal-access" contextual policy (any row in `sponsors`, deliberately
narrower than `challenges`' judge-inclusive `challenge-directory` policy).

**Representative invite links (H8, H43):** `GET/POST /api/enterprises/:enterpriseId/invite-links` lists active, finite role-free sponsor links or creates a new link with a seven-day expiry and ten redemptions. `POST /api/enterprises/:enterpriseId/invite-links/:linkId/withdraw` withdraws a role-free link belonging to that company. The enterprise-access contextual policy scopes all three routes; creation is idempotency-guarded and both mutations are audited in their transaction. Existing staff invite routes are unchanged. A sponsor manager's `PATCH /api/enterprises/:id` may set `representativeLimit` (null is unlimited). Links a representative creates record `created_by_representative`; while the company is at its limit, creating one and redeeming one (`/api/invites/accept`, `/api/invites/link-account`) fail with 409 `representative_limit_reached`, and `GET /api/invites/lookup` reports `representativeLimitReached`. Organisation links and staff additions are not bounded (`docs/sponsors.md` § Representative limit).

**Sponsor planning visibility (H71):** `GET/PUT /api/sponsor-pages/:page` reads or updates per-edition trilingual instructions for `challenges`, `merch` or `schedule`, each with an independent `shared` switch and an optional deadline (`dueDate`, a `YYYY-MM-DD` day, H73). With `schedule` shared, representatives read other companies' activities that have a slot at `GET /api/sponsor-activities`; those without one are drafts and stay private (H69). Sponsor managers alone can change these settings; writes preserve omitted fields and are audited transactionally. Both switches default off.

When the challenges page is shared, `GET /api/sponsor-challenges` lets sponsor representatives read the titles, descriptions, prizes and notes of other companies’ challenges, unrevealed ones included. The explicit projection excludes criteria, judging panels, evaluations and queue data. `observations` is a note to the organisation: written on challenge create and `PATCH` (at most 5000 characters, also after the reveal), versioned and audited, and never part of public reads. Challenge lists carry `enterprise_id` beside `enterprise_name`. The ordinary challenge routes retain their existing permissions. This portal view is authenticated and is never part of public feeds.

**Merchandising (H71, H72, H74):** `GET /api/sponsor-merch` returns the viewed edition’s companies available to the caller and their rows; sponsor representatives see their own companies, and, while merch is shared, other companies’ rows read-only. The `enterprises` response remains limited to companies the caller may write to, and row mutations still use the enterprise access policy. `sponsors:manage` sees all companies within fixture scope. An optional `location` filter accepts `totebag` or `stand`. Company-scoped `POST /api/enterprises/:enterpriseId/merch` and `PATCH/DELETE /api/enterprises/:enterpriseId/merch/:id` remain edition-guarded and audited transactionally; create uses `idempotencyGuard` so retries replay the original result. `PATCH` changes only the fields sent, so concurrent cell edits do not overwrite each other; `enterpriseId` moves a row and needs access to both companies. Companies are returned in sponsor order (priority, position, creation). `sponsor_merch_versions` retains the editor, action, and snapshot for every create, update and delete, including after the row is deleted. `GET /api/sponsor-merch/versions` lists the caller's company history, supports pagination and optional enterprise/item filters, and `POST /api/enterprises/:enterpriseId/merch/:id/versions/:versionId/restore` restores one record under the same id when it was deleted, adding a new version and transactional audit entry. Account erasure detaches the editor. Instructions use `/api/sponsor-pages/merch`.

Also owns **who judges** (`/api/enterprises/:id/judges`,
`/api/enterprises/:id/judge-candidates`). `GET /judges` returns every member plus
the outside judges (`external: true`), each with a `photoUrl` that is null unless
the caller may read that photo ([Directory](../directory.md)); `POST` and `DELETE` act on outside judges
(`enterprise_judges`) only, managed by a `queue:admin`/`sponsors:manage`
administrator or the company's own representatives (the
`enterprise-judge-manage` contextual policy). The candidate pool is every account
(searchable with `q`; optional `limit`/`offset` return a page plus `total`) and
adding one is silent. Outside judges get **no** sponsor-portal/FAQ access.
Adding or removing a member applies the judge role rules, audit and realtime
events in the same way; removing one also drops any outside entry, so they stop
judging. The company page's Members section shows this single list: `sponsors:manage`
adds and removes members, representatives remove outside judges only (the web
offers no way to add one).
`GET /api/enterprises/:id/members` is also readable by the company's own
representatives.

## challenges (H44, H74)

Sponsor-owned challenge templates bound to an enterprise: draft/published
status, hidden/visible visibility, a scheduled `available_from` reveal,
immutable version snapshots on edit, and winners. Admins control publication;
sponsor reps (via a `sponsors` row on their enterprise, not necessarily an
explicit capability) edit their own challenge's content and judging panel.
`GET /api/challenges/:id/versions` lists those snapshots to the challenge owner
or staff with challenge edit access. `POST /api/challenges/:id/versions/:versionId/restore`
restores one snapshot's editable content, creates another immutable version,
and writes an audit entry in the same transaction. Visibility, reveal timing
and mandatory participation stay as they are; the normal public-content and
judging-panel locks still apply.
