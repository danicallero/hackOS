# Database

Where each thing is stored, and which table is the truth when two of them say
the same. Columns, types and foreign keys are not repeated here: they are in
[`schema.dbml`](../apps/api/db/schema.dbml), generated from the database (paste
it into [dbdiagram.io](https://dbdiagram.io/)). Triggers, functions, checks and
indexes are only in the [migrations](../apps/api/db/migrations/). To change
anything, read [Changing the schema](./schema-changes.md).

`pnpm check:docs` fails when a table or view is missing from this page or no
longer exists.

**Areas:** [people and access](#people-and-access),
[editions and settings](#editions-and-settings),
[invitations](#invitations), [applications](#applications),
[companies and sponsors](#companies-and-sponsors),
[projects](#projects), [challenges and judging](#challenges-and-judging),
[schedule and attendance](#schedule-and-attendance),
[badges, tickets and wallet](#badges-tickets-and-wallet),
[certificates](#certificates), [help desk](#help-desk),
[notifications](#notifications), [Live Activities](#live-activities),
[catalogs and translations](#catalogs-and-translations),
[account removal and audit](#account-removal-and-audit).

## Names that mislead

| The table | Is really |
|---|---|
| `repos` | A **project**. GitHub is in `github_repo_links` |
| `submissions` | The **team**: who is in a project, invited or active. Not what was submitted |
| `project_submission_versions` | What was submitted, frozen each time |
| `sponsors` | One **person** representing a company. The company is `enterprises` |
| `attempt_review` | The judges' evaluation of one `queue_entries` row |
| `activities` | The scannable side of a `schedule` item. The programme is `schedule` |
| `sponsor_activities` | A company's talk, with or without a place in the programme |
| `email_verification_tokens` | Invitations and place confirmations. Email verification itself is Better Auth's `verifications` |
| `helper_profiles`, `mentor_profiles` | Two separate "published" switches, see [help desk](#help-desk) |

## Where is…?

| Question | The truth | Do not use |
|---|---|---|
| Is this account live? | `users.account_state = 'active'` | `users.anonymized_at`: unused, dropped in the next release (#2045). Anonymizing deletes the row |
| What may this person do? | View `user_effective_capabilities` | A role name, or `role_capabilities` on its own |
| May they enter the event? | View `user_event_access` | Having a row in `tickets`: it stays when access is lost |
| Are they a participant, mentor, sponsor or staff? | View `event_attendance_kinds` | The first role found |
| Which edition is running? | `editions.is_current` | `editions.status`: several can be `active`. `event_config`: unused, dropped in the next release (#2045) |
| Event name, dates and settings | View `edition_settings`: one row per edition, read with `readEventSettings()` (`lib/event-info.ts`) | `event_config` and `editions.settings_snapshot`: unused |
| Diet, shirt size, national ID | `users` | The application answers |
| University | The newest application answer (`lib/user-university.ts`) | `users`: it has no such column |
| What did they answer? | `application_responses.responses`, read with its own form version | The current form in `applications` |
| Who has a badge now? | `users.badge_id` with `users.badge_event_key` | `badge_id_history`: released badges only |
| Who is accredited? | `check_in_logs` | `time_logs` |
| Who is inside? | The latest `time_logs` row of each person | `check_in_logs` |
| Who ate, or attended a talk? | `activity_logs` | `activity_rsvps`: that is what they said they would do |
| Who is in a team? | `submissions` with `status = 'active'` | `repos.created_by` |
| Which challenges does a project enter? | `project_challenges` | `queue_entries`: it only exists once queues are generated |
| Where is a project in the queue? | `queue_entries.status`; the number people see comes from `queue/positions.ts` | `position` (a sort key) or `queue_history` |
| Is a room paused? | `rooms.is_paused` | |
| How many teams wait at a door? | `rooms.max_in_waiting_area`, else `queue_groups.max_in_waiting_area` | The column of the same name in `challenges`: unused, dropped in the next release (#2045) |
| Which judging form applies? | `queue_groups.judging_panel_criteria`, else the challenge's | |
| Whose name shows in the gallery? | `user_public_profiles.directory_visible` with `consented_at` | `users.gallery_show_name`: unused, dropped in the next release (#2045) |
| Whose challenge is it? | `challenges.enterprise_id` | `challenges.author`: unused, dropped in the next release (#2045) |
| Who won? | `challenge_winners`, public once `challenges.winners_published_at` is set | |
| Which company holds a slot? | `schedule.claimed_enterprise_id` | `schedule_enterprises`: companies shown on the item |
| Did a message arrive? | `notification_outbox` | `announcements` |
| Who changed this? | `audit_log` | |

## Rules that surprise

**Editions.** Most event data has an `event_key`. Its default is
`current_edition()`, which returns the edition asked for in the `X-Edition`
header, or the current one. Workers and a `psql` session have no header, so
they always get the current one.

- An insert that leaves out `event_key` is right; a list that forgets
  `event_key = current_edition()` mixes years.
- Rows with a parent copy its edition: the `edition_inherit_from_parent`
  trigger replaces whatever the insert said.
- Tables without `event_key` get the edition from their parent. Reach it with a
  join.
- The settings tables with a single row (`id = 1`) describe the current edition
  only, whichever edition is being viewed.

**Closed editions refuse writes.** The `edition_write_guard` trigger raises
`HKE01`, which the API answers as 409. It protects the tables that have an
`event_key` and carry the trigger. Children without the column
(`application_responses`, `submissions`, `queue_history`, `activity_logs`…)
rely on the API check alone, so do not write to them by hand. More in
[editions](./multi-edition-plan.md#3-authorization-and-closed-editions).

**Accounts being removed refuse writes.** `h54_require_active_user_reference`
runs on most columns that point at a person. It rejects a new reference to an
account that is not `active`. Clearing the reference is always allowed, and so
is recording the exit of someone still inside.

**Triggers that write for you**

| When | The database also |
|---|---|
| A challenge is inserted | Creates its queue: one `queue_groups` and one `queue_group_challenges` row |
| A challenge is inserted | Fills `author` for the previous release with a `sponsors` row that has no person, until that column is dropped (#2045) |
| The last challenge leaves a queue group | Deletes the group |
| The current edition is saved | Copies it to `event_config` for the previous release, and the other way round, until that table is dropped (#2045) |
| `users.badge_id` changes | Sets or clears `badge_assigned_at` and `badge_event_key` |
| `users.email` changes | Keeps the old and new address in `user_email_history` |
| A role, its access or an account changes | Revokes "accepted spot" certificates of people left without access |
| A certificate is revoked | Deletes its stored PDF |
| A role is given automatically | Skips it if someone took it away by hand (`user_role_removals`). Giving it by hand clears that |
| A room moves to another queue, or its queue is deleted | Clears the room's own waiting limit, and when and who gave it that queue |
| A protected role is assigned | Clears `user_roles.event_key`: it applies to every edition |
| A decision is recorded but not sent | Files the response in the form's active wave |

**Deleting.** Only `roles` has soft delete (`deleted_at`); every read must skip
those rows. Invitation links and certificates are revoked, wallet passes are
voided and a deleted programme item leaves its `activities` row as `archived`.
Everything else is really deleted.

**Texts in three languages.** A column such as `title_i18n` holds the
translations. The plain `title` beside it is a fallback for older clients and
exports. Write both through the API helpers, never one alone.

- `challenges`, `enterprises`, `rooms`, `editions` and `schedule.location`:
  the plain text is the first one written, in the order en, es, gl.
- `schedule`, `sponsor_activities` and `activities`: the plain title and
  description are in `primary_language`.

**Copies kept in step by the API.** Edit the first one; the second follows.

| Truth | Copy |
|---|---|
| `schedule` title, description, type, scanning | `activities` |
| `schedule` content while a company's talk is placed in it | `sponsor_activities` |
| `applications.template` when a form is saved | `application_form_versions`, never changed afterwards |

**Synthetic accounts.** `is_test_account` marks the accounts and projects used
for app store review. Ordinary reads must leave them out
([reviewer fixtures](./reviewer-fixtures.md)).

## People and access

```mermaid
erDiagram
  users ||--o{ user_roles : holds
  roles ||--o{ user_roles : "is given as"
  roles ||--o{ role_capabilities : allows
  roles ||--o{ role_grant_rules : "is given by"
  users ||--o| user_public_profiles : shares
  users ||--o{ sessions : "signs in"
  users ||--o{ diary_entries : saves
```

| Table | One row is | Written by |
|---|---|---|
| `users` | An account, for every edition: identity, diet, shirt size, badge held now, removal state. `notes` is for staff only | Better Auth at sign-up; account, applications, logistics |
| `accounts` | A sign-in method of a person. Holds the password hash | Better Auth; invitations |
| `sessions` | A signed-in device | Better Auth |
| `verifications` | A pending email check or password reset | Better Auth |
| `roles` | A role, for every edition. `position` orders them and `event_access` lets its holders in. Find a default one by `seed_key`, never by name: names can change | identity |
| `role_capabilities` | What a role says about one capability: allow, deny or inherit. The highest role that says something wins | identity |
| `user_roles` | A role held by a person in one edition; `event_key` is empty only for protected roles. `source` says why they have it | access, applications, invitations |
| `user_role_removals` | A role taken away from a person by hand in one edition, so automatic grants do not give it back | identity |
| `role_grant_rules` | An automatic grant or removal: on linking or unlinking a company, or on receiving another role | identity |
| `role_seed_defaults` | What a default role allows out of the box, to restore it | Migrations only |
| `user_public_profiles` | The networking profile. No row means not visible | directory, onboarding, help desk |
| `diary_entries` | A person or a company saved by someone, with their private note | diary |
| `content_reports` | A report about a project or a profile. The content is read live, never copied | reports |
| `onboarding_step_states` | What a person decided at one onboarding step, per edition | onboarding |

| View | Answers |
|---|---|
| `user_effective_capabilities` | What each person may do in the edition in scope |
| `user_event_access` | Who may enter in the edition in scope |
| `user_effective_role_name` | The role shown next to a name: the highest visible one |
| `event_attendance_kinds` | Participant, mentor, sponsor or staff, per edition. Participant wins. The Participant and Mentor roles count by `seed_key`, whatever their name |
| `edition_participation` | Which editions a person took part in, by role, application or company |

Deep dives: [access](./api/access.md), [identity](./api/identity.md),
[public profile](./directory.md), [diary](./diary.md),
[onboarding](./onboarding.md).

## Editions and settings

```mermaid
erDiagram
  editions ||--o{ applications : has
  editions ||--o{ enterprises : has
  editions ||--o{ schedule : has
  editions ||--o{ repos : has
```

| Table | One row is | Written by |
|---|---|---|
| `editions` | One year of the event: `draft`, `active` or `closed`, with its name, dates and settings. `is_current` marks the one running | event, editions, onboarding, TV, help desk |
| `edition_settings` | View: the settings of each edition in `editions` | Nobody |
| `event_config` | Unused: a copy of the current edition for the previous release, dropped in the next one (#2045) | Triggers |

- **Each edition keeps its own settings**: dates, venue, Wi-Fi, project rules,
  pass, TV language, shirt sizes, onboarding. Changing edition only moves
  `is_current`; nothing is copied. Only the Wi-Fi password does not come back:
  it is erased when the edition is left.
- To read them, use the view `edition_settings`, in one of three ways: the
  current edition (what the public site, the TVs and emails show), the edition
  the request is looking at (`current_edition()`), or the edition of the row at
  hand, as `project_eligibility` does with each project.
- To write them, call `lockEventSettings()` before locking any row of
  `editions`, then `saveEventSettings()`.
- `name` is never empty because it labels the edition. While
  `name_is_placeholder` is true nobody has named the event, and the view returns
  `NULL`.
- These single-row tables are not per edition, so check them after changing
  edition: `queue_settings`, `wallet_settings`, `certificate_settings`,
  `live_activity_settings`, `notification_automation_settings` and
  `sponsor_faq`.

Deep dives: [editions](./multi-edition-plan.md),
[event settings](./event-config-wallet.md).

## Invitations

```mermaid
erDiagram
  user_invite_links ||--o{ user_invite_link_redemptions : "is used in"
  enterprises ||--o{ user_invite_links : "invites with"
  enterprises ||--o{ email_verification_tokens : "invites with"
  users ||--o{ email_verification_tokens : receives
```

| Table | One row is | Written by |
|---|---|---|
| `email_verification_tokens` | A one-use link sent by email. `type` says which: account or company invitation, place confirmation, removal of an unverified account | account, applications, account removal |
| `user_invite_links` | A reusable invitation link, for staff, sponsors or participants, with the roles it gives | identity, sponsors |
| `user_invite_link_redemptions` | One use of that link | identity |
| `enterprise_invite_links` | Nothing: unused, dropped in the next release (#2045) | Nobody |
| `enterprise_invite_link_redemptions` | Nothing: unused, dropped in the next release (#2045) | Nobody |

## Applications

```mermaid
erDiagram
  applications ||--o{ application_form_versions : "is frozen in"
  applications ||--o{ application_responses : receives
  application_form_versions ||--o{ application_responses : "was answered with"
  users ||--o{ application_responses : sends
  application_responses ||--o{ applicant_reviews : "is scored in"
  applications ||--o{ application_grants_roles : gives
```

| Table | One row is | Written by |
|---|---|---|
| `applications` | A **form** of one edition, as organizers edit it now. Not a person's application | applications |
| `application_form_versions` | The form as it was at one save. A trigger refuses any update | applications |
| `application_responses` | A person's application: answers, status and decision | applications |
| `applicant_reviews` | One reviewer's score of a response | applications |
| `application_response_rejections` | A rejection the response went through before being returned as a draft | applications |
| `application_grants_roles` | A role the form gives when a place is confirmed | applications |
| `application_late_grants` | Leave for one person to apply out of time. Used up on submitting | applications |
| `application_duplicate_cases` | A decision about two responses that look like one person | applications |

- `accepted_internal`, `rejected_internal` and `waitlist_internal` are decisions
  **not sent yet**. The applicant still sees "in review".
- Diet is taken out of the answers on submitting and kept in `users`. Shirt size
  and national ID are also written to `users`, and those are the ones to use.
- Confirming gives the roles and the ticket. Returning or declining takes the
  roles back.

Deep dives: [applications](./api/applications.md),
[duplicates](./duplicate-applications.md).

## Companies and sponsors

```mermaid
erDiagram
  enterprises ||--o{ sponsors : "is represented by"
  users |o--o{ sponsors : represents
  enterprises ||--o{ enterprise_judges : "judges with"
  enterprises ||--o{ challenges : offers
  enterprises ||--o{ sponsor_activities : prepares
  schedule |o--o| sponsor_activities : shows
```

| Table | One row is | Written by |
|---|---|---|
| `enterprises` | A company in one edition. Next year it is a new row | sponsors |
| `sponsors` | A representative. A row with no `user_id` is nobody: only the previous release uses it, and it goes with `challenges.author` (#2045). Leave it out of every count | sponsors, invitations; trigger on `challenges` |
| `enterprise_judges` | A judge who does not represent the company | sponsors |
| `sponsor_stand_tags` | An NFC tag or printed QR of a stand | sponsors |
| `sponsor_activities` | A company's talk. Without `schedule_id` it is a draft | sponsors |
| `sponsor_activity_versions` | Nothing: unused, dropped in the next release (#2045). Changes are in `audit_log` | Nobody |
| `sponsor_slot_settings` | How many slots each company may take in an edition | sponsors |
| `sponsor_merch` | Something the company brings to the tote bag or the stand | sponsors |
| `sponsor_merch_versions` | A copy after each change. It outlives the item, to restore it | sponsors |
| `sponsor_page_instructions` | Text, due date and sharing of one planning page, per edition | sponsors |
| `sponsor_faq` | The only row: questions and answers for sponsors | sponsors |

- **Who can judge for a company:** view `enterprise_judge_links`, which joins
  representatives and extra judges. `enterprise_judges` alone misses the
  representatives.
- A company's own slot limit is `enterprises.slot_claim_limit`; empty means the
  edition's limit.

| View | Answers |
|---|---|
| `enterprise_judge_links` | Everyone who may judge for each company, and whether they represent it |

Deep dives: [sponsors](./sponsors.md), [sponsor planning](./sponsor-planning.md).

## Projects

```mermaid
erDiagram
  repos ||--o{ submissions : "has as team"
  users ||--o{ submissions : "belongs through"
  repos ||--o{ project_challenges : enters
  challenges ||--o{ project_challenges : "is entered by"
  repos ||--o{ project_submission_versions : "is frozen in"
  project_form_versions ||--o{ project_submission_versions : "was answered with"
  repos ||--o{ project_files : uploads
```

| Table | One row is | Written by |
|---|---|---|
| `repos` | A project, draft or submitted, with its working answers | projects |
| `submissions` | A person in a team: `invited`, `active` or `declined` | projects |
| `project_challenges` | A project's intention to enter a challenge | projects |
| `project_form_versions` | A saved project form. The newest one is in use, in every edition | projects |
| `project_submission_versions` | The project, team and challenges at the moment of submitting. The gallery shows the last one | projects |
| `project_files` | A file uploaded to a project | projects |
| `project_edit_requests` | Nothing: unused, dropped in the next release (#2045) | Nobody |
| `github_accounts` | The GitHub account of a person | github |
| `github_user_installations` | A GitHub App installation that person controls | github |
| `github_repo_links` | The repository linked to a project, one each | github |
| `github_commits` | A commit seen in that repository | github |
| `github_pull_requests` | A pull request seen in that repository | github |

| View | Answers |
|---|---|
| `project_eligibility` | Whether a project can be judged: submitted, not excluded, and within the team size |

Deep dives: [projects](./projects.md), [GitHub activity](./github-activity.md).

## Challenges and judging

```mermaid
erDiagram
  queue_groups ||--o{ queue_group_challenges : joins
  challenges ||--o| queue_group_challenges : "is judged in"
  challenges ||--o{ queue_entries : "is queued in"
  repos ||--o{ queue_entries : waits
  enterprises ||--o{ rooms : "is lent"
  queue_groups ||--o{ rooms : "is served in"
  queue_entries ||--o| attempt_review : "is scored in"
  queue_entries ||--o{ queue_history : records
```

| Table | One row is | Written by |
|---|---|---|
| `challenges` | A challenge of one company, its judging form and its timing | challenges |
| `challenge_versions` | A copy of the challenge after each change, to restore it | challenges |
| `challenge_winners` | A place given to a project. Private until published | challenges |
| `queue_groups` | A judging queue. It belongs to one company and holds one or more of its challenges. Sets how many teams wait at each door | Trigger on `challenges`; queue |
| `queue_group_challenges` | A challenge in its queue. Each challenge has exactly one | Trigger on `challenges`; queue |
| `queue_entries` | A project's turn for one challenge | queue, projects |
| `queue_history` | One action on an entry: called, no-show, moved… | queue |
| `rooms` | A judging room: name and location, the company it is lent to, the queue it serves now, its own waiting limit if it has one, and whether it is paused | queue |
| `queue_settings` | The only row: the judging window, the call timings and from when teams choose their time | queue |
| `judging_session` | A judge with an entry open. No `ended_at` means they are judging now | queue |
| `judging_field_leases` | A short lock on one question while a judge types | queue |
| `attempt_review` | The evaluation of an entry, shared by its judges | queue |
| `attempt_review_versions` | One change to that evaluation, with its author | queue |

- **`queue_status` has three values nothing writes:** `skipped`, `no_show` and
  `returned_to_queue`. `notification_channel.discord` and
  `token_type.primary_email` are the same. They stay: taking a value out means
  recreating the type (#2046).
- **A room has two links to a company.** `rooms.enterprise_id` says whose it is
  and `rooms.queue_group_id` what it serves. The foreign key takes both columns,
  so a queue of another company is refused.
- **Two unique indexes keep the order.** A project is called or judged in one
  place at a time, and a room has one team inside.
- A team that does not show up goes back to `waiting`. The no-show is only in
  `queue_history` and `call_count`.
- `queue_entries.priority` is unused and always 0; it goes in the next release
  (#2045).

Deep dives: [queue groups](./queue-groups.md),
[judging timing](./project-lifecycle-audit.md),
[queue console](./queue-operator.md).

## Schedule and attendance

```mermaid
erDiagram
  schedule |o--o| activities : "is scanned as"
  activities ||--o{ activity_logs : records
  activities ||--o{ activity_rsvps : "is answered in"
  activities ||--o{ activity_rsvp_settings : asks
  schedule ||--o{ schedule_speakers : has
  schedule ||--o{ schedule_enterprises : shows
  users ||--o{ time_logs : "enters and leaves"
  users ||--o{ check_in_logs : "is accredited"
```

| Table | One row is | Written by |
|---|---|---|
| `schedule` | An item of the programme: time, place, audience and content | logistics; sponsors for slots |
| `activities` | The same item for scanning and RSVPs. Created with it, and kept as `archived` when the item is deleted | logistics |
| `schedule_owners` | Who makes sure an item goes well: an account or a plain name | logistics |
| `schedule_speakers` | A speaker with an account. Others are names in `schedule.guest_speakers` | logistics |
| `schedule_enterprises` | A company shown on the item | logistics, sponsors |
| `check_in_logs` | An accreditation: a badge handed to a person | logistics |
| `time_logs` | An `in` or an `out` at the door | logistics; a worker closes open entries at the end |
| `activity_logs` | A scan at a meal or activity | logistics |
| `activity_rsvp_settings` | Whether an activity asks for an answer, from whom and until when | rsvps, logistics |
| `activity_rsvps` | An answer. No row is unanswered; `attending` empty is "not sure" | rsvps |
| `activity_rsvp_reminders` | A reminder already sent to a person | reminders |
| `meal_scan_batches` | A group of offline meal scans sent together. No current client sends them | logistics |
| `meal_scan_batch_items` | One scan of that group | logistics |

- **Three records of being there.** Accreditation, door and activity are
  different facts. Verified hours are not stored: they are computed from the
  door, activity scans and resolved help requests. Removing an account freezes
  them in `anonymous_participants`, without counting help requests.
- An empty `schedule.audiences` means everyone.
- `schedule.sponsor_slot` marks an hour a company can take, and
  `slot_template` keeps what the item said before, to restore it on release.

Deep dives: [logistics](./api/logistics.md), [RSVPs](./catering-rsvp.md),
[schedule kinds](./schedule-categories.md).

## Badges, tickets and wallet

```mermaid
erDiagram
  users ||--o{ tickets : "has one per edition"
  users ||--o{ badge_id_history : released
  users ||--o{ wallet_passes : saves
  wallet_passes ||--o{ wallet_pass_devices : "is installed on"
  wallet_operations ||--o{ wallet_operation_passes : updates
  wallet_passes ||--o{ wallet_operation_passes : "is updated by"
```

| Table | One row is | Written by |
|---|---|---|
| `tickets` | The entrance QR of a person in one edition. It stays if access is lost, and stops working | wallet |
| `badge_id_history` | A badge code a person no longer holds | logistics |
| `scanner_revoked_badges` | The digest of a badge of a removed account, refused in that edition | account removal |
| `scanner_revoked_tickets` | The digest of a ticket of a removed account | account removal |
| `wallet_passes` | An Apple or Google pass, for a ticket or a badge | wallet |
| `wallet_pass_devices` | A device where an Apple pass is installed | wallet |
| `wallet_access_tokens` | A temporary link to save a pass without signing in | wallet |
| `wallet_operations` | A refresh or alert sent by staff to the passes | wallet |
| `wallet_operation_passes` | That operation for one pass, with its retries | wallet |
| `wallet_settings` | The only row: pass design. Empty columns use the deployment's value | wallet |
| `wallet_artwork` | An uploaded image for the pass | wallet |

Deep dive: [event settings and wallet](./event-config-wallet.md).

## Certificates

```mermaid
erDiagram
  certificate_types ||--o{ attendance_certificates : defines
  users |o--o{ attendance_certificates : receives
  users ||--o{ certificate_approvals : "is awarded hours in"
```

| Table | One row is | Written by |
|---|---|---|
| `certificate_types` | A kind of certificate: wording and requirements | certificates |
| `certificate_settings` | The only row: minimum hours and issuer | certificates |
| `certificate_approvals` | Hours awarded to a person by hand. They win over the measured ones | certificates |
| `attendance_certificates` | An issued certificate, with its frozen content and public code | certificates; a trigger can revoke it |

- `superseded_at` means a newer one exists and this one is still valid.
  `revoked_at` means it is not.
- `legacy_variant` is not legacy: it still decides the rules of the built-in
  types.

Deep dive: [certificates](./certificates.md).

## Help desk

```mermaid
erDiagram
  users ||--o{ helper_profiles : "offers help in"
  helper_profiles ||--o{ helper_topics : knows
  help_topics ||--o{ helper_topics : "is known by"
  helper_profiles ||--o{ helper_availability : "is free in"
  users |o--o{ help_requests : asks
  help_requests ||--o{ help_request_recipients : "is sent to"
```

| Table | One row is | Written by |
|---|---|---|
| `help_requests` | A request for help and who took it | helpdesk |
| `help_request_topics` | A category of the request | helpdesk |
| `help_request_recipients` | A helper who was told about it | helpdesk |
| `helper_profiles` | A person listed as helper in one edition | helpdesk |
| `helper_topics` | A category the helper knows | helpdesk |
| `helper_profile_challenges` | A challenge the helper wants to be told about. No rows means all | helpdesk |
| `helper_availability` | Hours the helper said they would be free | helpdesk |
| `helpdesk_open_windows` | An opening period. No rows means always open | helpdesk |
| `mentor_profiles` | Whether a person shows as mentor to people who scan them, per edition | directory |

- **Two switches.** `helper_profiles.published` lists a person in the help desk.
  `mentor_profiles.published` shows their expertise on the public profile. One
  does not change the other, and the expertise of both is `helper_topics`.
- Name, photo and bio are never copied: they come from `users` and
  `user_public_profiles`.

Deep dive: [help desk](./help-desk.md).

## Notifications

```mermaid
erDiagram
  announcements ||--o{ announcement_recipients : "is aimed at"
  announcements ||--o{ announcement_reads : "is read in"
  users ||--o{ notification_outbox : receives
  users ||--o{ notification_preferences : chooses
  sessions |o--o{ push_tokens : registers
```

| Table | One row is | Written by |
|---|---|---|
| `notification_outbox` | One message to one person by one channel. The `in_app` rows **are** the inbox | notifications and every module that sends |
| `notification_preferences` | A channel turned on or off for a category. No row means the default. For promotional email it is also the proof of consent: when and where the person decided, and when their address stopped working | notifications |
| `push_tokens` | An app installation that can receive push | notifications |
| `announcements` | A notice by staff, for screens, people or both | notifications |
| `announcement_recipients` | A person chosen by hand. No rows, roles or diets means everyone | notifications |
| `announcement_reads` | A person who read it | notifications |
| `event_email_reminders` | A scheduled reminder email before the event | reminders |
| `notification_automation_settings` | The only row: activity reminders on or off, and how early | notifications |

Deep dive: [notifications](./notifications.md).

## Campaigns

```mermaid
erDiagram
  campaigns ||--o{ campaign_pieces : contains
  campaign_pieces ||--o{ campaign_piece_versions : "is saved in"
  campaigns ||--o{ campaign_assets : keeps
  campaign_piece_versions ||--o{ campaign_renders : "is drawn in"
  campaigns ||--o{ campaign_deliveries : "goes out in"
  campaign_deliveries ||--o{ campaign_delivery_items : carries
  campaign_deliveries ||--o| campaign_sends : "is sent in"
  campaign_sends ||--o{ campaign_send_recipients : reaches
  campaign_deliveries ||--o{ campaign_publications : "is published in"
  campaign_publications ||--o{ campaign_publication_corrections : "is corrected by"
```

| Table | One row is | Written by |
|---|---|---|
| `campaigns` | A campaign of one edition: name, objective, `active` or `archived` | campaigns |
| `campaign_pieces` | A design made from one template, with the number of its latest version | campaigns |
| `campaign_piece_versions` | The content of a piece in each language at one save. Only its author can change | campaigns |
| `campaign_assets` | An image or video, `uploaded` or `generated`. The file is in private storage | campaigns |
| `campaign_renders` | A file asked for from a version, in one language, format and output. It is also the job the render worker leases | campaigns; the render worker |
| `campaign_deliveries` | What goes out to one destination, `email` or `social`: `draft`, `approved` or `canceled` | campaigns |
| `campaign_delivery_items` | A file of a delivery, in order, pinned to the version it came from | campaigns |
| `campaign_delivery_emails` | The subject and body of an email delivery in one language | campaigns |
| `campaign_delivery_audiences` | Who an email delivery is for, kept as filters and not as people | campaigns |
| `campaign_delivery_posts` | The network, placement, language and text of a social delivery, with its title and tags in a forum and who it notifies in Discord | campaigns |
| `campaign_sends` | The only send a delivery can have, and why it stopped | campaigns; a worker |
| `campaign_send_recipients` | One person of that send and what happened with their message, without name or address | campaigns; a worker |
| `campaign_scheduled_sends` | A time chosen to send an email, with the number of people confirmed | campaigns; a worker |
| `edition_brand_colors` | A color an edition chose for its brand; the templates have a default for the rest | brand |
| `edition_brand_files` | The logo, drawing or typeface an edition has in one slot of its brand. The file is in private storage | brand |
| `discord_settings` | The Discord server where an edition publishes, and which roles sponsors and organizers get there | campaigns |
| `discord_accounts` | The Discord account of a person, proved by signing in there | campaigns |
| `discord_given_roles` | A role that hackOS gave to a Discord account in an edition, or has to give | campaigns; a worker |
| `campaign_publications` | One attempt to publish a post, with the exact content sent to the network | campaigns; a worker |
| `campaign_publication_corrections` | A new text for a post that is already out, and whether the network confirmed it | campaigns |

- **Editing an approved delivery takes the approval away.** `revision` counts the
  edits, and what goes out names the revision that was approved.
- At most one publication of a delivery is neither `failed` nor `canceled`.

Deep dive: [campaigns](./campaigns.md).

## Live Activities

```mermaid
erDiagram
  users ||--o{ live_activity_devices : registers
  live_activity_devices ||--o{ live_activity_sessions : shows
  live_activity_kind_settings ||--o{ live_activity_kind_roles : "is for"
```

| Table | One row is | Written by |
|---|---|---|
| `live_activity_settings` | The only row: how many at once, and lead times | live-activities |
| `live_activity_kind_settings` | A kind of activity: on or off, and its order | live-activities |
| `live_activity_kind_roles` | A role that receives that kind | live-activities |
| `live_activity_kind_opt_outs` | A kind a person turned off | live-activities |
| `live_activity_kind_orders` | A person's own order of kinds | live-activities |
| `live_activity_devices` | A phone that can show them | live-activities |
| `live_activity_sessions` | An activity on that phone, open or ended | live-activities |

Deep dive: [Live Activities](./live-activities.md).

## Catalogs and translations

| Table | One row is | Written by |
|---|---|---|
| `universities` | A university | logistics |
| `university_degrees` | A degree | logistics |
| `food_intolerances` | A food intolerance. `users.food_intolerances` holds their ids | logistics |
| `help_topics` | A help desk category | helpdesk |
| `form_libraries` | The list behind one form question, for an application or the project form | form-libraries |
| `form_library_values` | A value of that list. Answers keep its **name**, not its id | form-libraries |
| `library_duplicate_dismissals` | Two values someone said are not the same. Its ids point at one of four tables, so there is no foreign key; triggers clean it | Shared merge helper |
| `translation_memory` | An approved or suggested translation of a text, to reuse it | translations |
| `statistics_scope_panel_role_access` | An exception: a role may or may not see one statistics panel | statistics |

Deep dives: [question libraries](./form-libraries.md),
[translations](./translations.md), [statistics](./statistics-dashboard.md).

## Account removal and audit

```mermaid
erDiagram
  anonymous_participants ||--o{ anonymous_participant_editions : "took part in"
  anonymous_participants ||--o{ anonymous_participant_fields : answered
  users ||--o{ data_subject_requests : asks
  users |o--o{ audit_log : acts
```

| Table | One row is | Written by |
|---|---|---|
| `anonymous_participants` | A removed person who had been accredited: verified minutes, no identity | account removal |
| `anonymous_participant_editions` | One edition of that person, with its minutes. Nothing reads it, and it stays: it is the only record of the editions they attended (#2046) | account removal |
| `anonymous_participant_fields` | An answer the form marked to keep anonymously | account removal |
| `account_removal_pin_challenges` | A PIN sent to confirm the removal | account removal |
| `user_email_history` | An address the person has used, to find and erase its copies | Trigger on `users` |
| `data_subject_requests` | A request to export or delete personal data | exports, account removal |
| `audit_log` | A sensitive change: who, what and when | Every module, in the same transaction |
| `idempotency_keys` | An answered request, to repeat the answer if it is sent again | API |
| `review_fixture_accounts` | A synthetic account for store review | account removal |
| `review_fixture_queues` | The synthetic project and queue of that account | account removal |

**What is left when an account goes.** The `users` row is deleted in both ways
out. Someone never accredited leaves nothing of their own. Someone accredited
leaves only the three `anonymous_*` tables, and nothing links them to the
person. Besides that:

- Projects with other members stay, without the person. A solo project goes,
  with its queue entries and reviews.
- Work done for others stays without its author: audit entries, queue history,
  scans of other people, content edits. Reviews of applications are the
  exception: they are deleted with their reviewer.
- Badge and ticket codes stay as digests, so an offline scanner cannot reuse
  them.
- Certificates are deleted, and their codes stop verifying.

Deep dives: [account deletion](./account-deletion.md),
[every table, one by one](./account-deletion/data-lifecycle.md),
[audit trail](./audit-trail.md).
