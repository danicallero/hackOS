# API: exports, statistics, certificates and telemetry

Part of the [API reference](README.md).

## exports (H54, H56)

The export center brings together the operational CSVs, the configurable batch
application export, activity attendance, presence-register data and the
existing statistics/judging downloads. Operational CSV exports (attendance,
meals, applications, staff scan stats and activity attendance) remain gated by
`exports:run`; raw presence-register data remains gated by `logistics:stats`:

- `GET /api/exports/applications/catalog` returns profile fields, response
  metadata, and fields from current plus immutable historical form versions.
  Recorded field renames share a column under their latest key. If the latest
  key is absent from a response, the export reads the earlier answer from the
  response’s form snapshot. Historical fields without a recorded rename
  remain selectable.
- `POST /api/exports/applications.zip` accepts a multi-select `statuses` list,
  an ordered `fields` list (`profile`, `metadata`, or a form `answer`), and a
  document scope of `none`, `all`, or `shared`. `response_ids` narrows the
  export to specific responses (the review list's selection or filter), and
  `exclude_personal_data` refuses name, surname, email, DNI and note columns
  and names archived files by response ID; free-text answers are exported as
  written. Statuses include the sent `waitlist` state.
- `GET /api/exports/activities/catalog` lists all meal and `requires_scan`
  activities with their schedule and live attendance counts.
- `POST /api/exports/activities.csv` accepts `activity_ids`, `mode=people|scans`
  and a language. `people` returns one row per person and activity, including
  repeat count and first/last attendance; `scans` returns the raw activity
  register with operator, notes and source identifiers.
- `GET /api/exports/presence-log.csv` exports the raw in/out presence register
  with subject contact fields, operator and notes. The existing
  `/api/presence/hours/export.csv` remains the reduced/full hours export.

The ZIP always contains the selected CSV columns. Headers use field keys rather
than translated question text or application names; repeated keys receive
numeric suffixes in selection order (`key`, `key (2)`). The university is only
available as the university form answer, exported as its catalog name. `documents=all` includes
every saved file found in each response's immutable form snapshot;
`documents=shared` additionally requires the field's
`shareable_with_sponsors` policy and the applicant's explicit
`<fieldKey>__shared_with_sponsors` consent. Missing storage objects are
omitted, audited against their response, and reported in the
`x-export-file-failures` header. Batch exports exclude inactive, anonymized,
and synthetic test accounts, just like the other operational exports. The
GDPR-style data-subject request workflow (export or deletion, the latter also
requiring `ADMIN_ALL`) remains asynchronous and uses its existing proxied,
owner-or-staff download route.

The web exposes each export beside the data it belongs to: configurable
application exports in Applications, attendance and presence exports in their
Logistics workspaces, aggregate statistics in Statistics, judging exports in
the judging queue, and a role-filterable user roster in Users. Each opens in
the shared editor side panel so scope and output columns are chosen before the
download begins; there is no standalone export-center route. Application export
fields are grouped by profile, response metadata and individual form. Each group
can be selected or cleared at once and expanded to adjust individual fields;
search reveals matching fields and group selection affects only those matches.

## statistics (H27)

Generic dashboard scopes, server-side aggregation, panel ACLs and safe exports.
Full detail, including the application dashboard: [`statistics-dashboard.md`](../features/statistics-dashboard.md).

The generic dashboard boundary is `GET /api/statistics/scopes` followed by
`POST /api/statistics/query`. Scopes are explicit `application:<id>` and
`role:<id>` resources; the response exposes only scopes and panel ids the
caller is authorized to query. A query may select compatible scopes together,
and aggregation happens in Postgres/service code before the response is sent
to the browser. `GET /api/exports/statistics.csv` reuses that same query
boundary and never exports raw application answers or derived source fields.

The general audience is selected in the role capability editor with
`logistics:stats`. Those readers inherit reportable application panels and
generic role dimensions; the winning per-panel `allow`/`inherit`/`deny`
exception from the caller's assigned roles applies at query time. A direct
panel `allow` can share a limited statistic with someone who has no general
statistics capability, while `deny` overrides the general fallback. Statistics
managers can manage every scope's overrides through
`GET`/`PUT /api/statistics/access`, using the same role-position tri-state
semantics as H8. The corresponding role-specific `DELETE` resource clears all
statistics overrides for that role and scope without changing its general
Logistics capability.

Application-question panels are opt-in via the field's `statistics.enabled`
configuration. Retained form templates use the normalized statistics shape,
and the API has no application-specific routes or `reporting` alias; newly added questions do not become statistics automatically. Configured enum options are retained
when their response count is zero. Sensitive derived dimensions such as age
and study level are calculated server-side against the event reference date;
the raw source value is never included in a statistics response.

Application-scope form and logistics distributions accept a
`participant_filters` object on the dashboard query and CSV export. Keys are
selected `application:<id>` scopes. Each value is an array containing any of
`confirmed`, `accepted_internal`, and `accepted`; an empty array includes every
non-draft response. Drafts are always excluded. Applications without an entry
use the confirmed-only default. The legacy
`participant_filter=confirmed|submitted` parameter remains supported and sets
the fallback for all selected applications.

These filters do not change application lifecycle counts, confirmation panels,
time series, or role-scope distributions. The dashboard presents scope and
participant filters on the Before phase; During and After are event-wide
operational views.

Personal panel visibility, order, size, chart type, and layout preferences are
stored through `/api/me/ui-prefs` and therefore follow the account across
devices. The server treats those preferences as presentation only; scope and
panel authorization is never delegated to them.

## certificates (#1083)

Attendance certificates issued by the organization and verifiable by public
code. Full detail: [`certificates.md`](../features/certificates.md).

**Certificate lists (H53).** `GET /api/certificates/participants` and `/issued` filter (`q`, `status`, `universityId`/`guestsOnly`) and sort (`sort`, `dir`) on the server; with `limit` the participants roster also returns `total`, per-status `counts` and the `universities` list. Without `limit` the response is unchanged.

## telemetry (#544)

Accepts browser refetch-storm observations and exposes them as Prometheus
counters (H38, H41-H42). No database state.
