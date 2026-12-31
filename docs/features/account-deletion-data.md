# Account removal: data by table (H54)

What [account deletion](./account-deletion.md) does with each piece of data about a person.
Unless a row says otherwise, it applies to both outcomes and every edition, at finalization.
"Clear" means that the row stays and the reference to the person becomes empty. Only the rows
in [What stays](#what-stays) survive as anonymous data.

Update this file when a table gains a reference to a person or a field that can identify one.

## Account and access

| Data | What happens |
|---|---|
| `users` | Deleted, with its photo |
| `users` diet fields | Kept only during a pending exit, in case a meal is being served. Cleared before finalization and never copied anywhere |
| `users.badge_id`, `badge_id_history`, `tickets` | Deleted. The digest of each code goes to the denylist of its edition (see [What stays](#what-stays)) |
| `accounts`, `sessions`, `push_tokens`, `live_activity_devices`, `live_activity_kind_opt_outs`, `live_activity_kind_orders` | Deleted at preparation. In a pending exit they stay until finalization, and no session can outlive the recovery deadline |
| `github_accounts`, `github_user_installations` | Deleted |
| `account_removal_pin_challenges` | Deleted. It only ever held a digest of the PIN |
| `verifications` | Rows of this person deleted, and also any row that matches no active user, because an orphan can hide an email |
| `email_verification_tokens`, `user_email_history` | Deleted |
| `user_roles`, `user_role_removals` | The person's rows deleted; `assigned_by` and `removed_by` cleared on others |
| `user_invite_links` | `created_by` cleared; the link stays |
| `user_invite_link_redemptions` | Deleted: it holds email, name, address and browser |
| `notification_preferences` | Deleted with its audit history, consent to promotional email and the date its address failed included (#1420). An old unsubscribe link then changes nothing and answers the same |
| `notification_outbox`, `announcement_reads`, `announcement_recipients`, `activity_rsvp_reminders` | Deleted |
| `idempotency_keys` | Rows that identify the person deleted, also those with their full name in the answer. The key of a self-service removal moves to a scope without identity and only says that it finished |

## Applications

| Data | What happens |
|---|---|
| `application_responses` and their files | Deleted, drafts included. Before that, the answers marked for anonymous audit are copied (see [What stays](#what-stays)). In a pending exit they stay until finalization |
| `applicant_reviews` | Deleted, both the reviews of the person and the ones they wrote |
| `application_late_grants` | The person's deleted; `created_by` cleared on others |
| `application_response_rejections` | `rejected_by` cleared |
| `application_duplicate_cases` | References cleared. The merged answers were already deleted when the case closed |
| `application_form_versions`, `project_form_versions` | They stay, because they say what each answer was for. `created_by` cleared |
| `universities`, `university_degrees`, `food_intolerances`, `help_topics` | The values stay. Who proposed them is cleared |

## Presence, meals and wallet

| Data | What happens |
|---|---|
| `check_in_logs`, `time_logs`, `activity_logs` | The verified minutes are calculated and the person's rows deleted. The staff member who scanned is cleared on others |
| `activity_rsvps` | Deleted with the diet fields |
| `meal_scan_batches` | `submitted_by` cleared. Counts, status and the synthetic marker stay |
| `meal_scan_batch_items` | Rows with the person's badge, id or email deleted |
| `certificate_approvals`, `attendance_certificates` | Deleted in every edition (#1083). Their codes and files then verify like unknown ones |
| `wallet_passes`, `wallet_pass_devices` | Voided at preparation, also in a pending exit, and deleted at finalization. Canceling does not bring the pass back |
| `wallet_access_tokens` | Deleted |
| `wallet_operations` | `actor_id` cleared |

## Profile, contacts and help desk

| Data | What happens |
|---|---|
| `user_public_profiles` | Deleted, with the CV |
| `diary_entries` | Deleted, both the person's own and the ones about them |
| `content_reports` | Deleted, both filed by and about the person |
| `onboarding_step_states`, `mentor_profiles` | Deleted |
| `helper_profiles`, `helper_topics`, `helper_availability`, `help_request_recipients` | Deleted |
| `help_requests` | The person's own: the requester, description and location are cleared, and open or claimed ones are cancelled. A request they were solving opens again for someone else |

## Projects and judging

| Data | What happens |
|---|---|
| `submissions` | The person's deleted; `invited_by` cleared on others |
| `repos`, `github_repo_links` | A project without other members is deleted, with its files, queue entries and judging. A shared one stays with its name. If the person created it, the creator, the GitHub address and the link are removed; if they only linked the repository, the link is removed |
| `project_files` | The files the person uploaded are deleted, also from shared projects |
| `project_submission_versions` | `actor_id` cleared |
| `judging_sheets` | A judge's own sheet is deleted when the team has a shared one. Otherwise the author and the private notes are cleared |
| `attempt_review_versions`, `judging_session`, `queue_history`, `challenge_winners` | The person is cleared; the shared result stays |
| `queue_groups`, `rooms` | Who created or assigned them is cleared |

## Sponsors, schedule and staff work

| Data | What happens |
|---|---|
| `sponsors` | The person's rows deleted. The company and its challenges stay |
| `challenge_versions`, `sponsor_merch_versions` | `editor_id` cleared |
| `schedule_owners`, `schedule_speakers` | The person's rows deleted; who assigned them is cleared. Their name is never copied to a text |
| `sponsor_activities`, `schedule.slot_template` | The person is removed from the speakers |
| `announcements` | The author is cleared |
| `campaigns`, `campaign_piece_versions`, `campaign_assets`, `campaign_deliveries` | The author, and who approved a delivery, are cleared. The rest belongs to the organization and stays (#1420) |
| `campaign_company_reviews` | Who asked and who answered are cleared. What the company said stays (#2207) |
| `campaign_renders`, `campaign_publication_corrections` | Who asked, or corrected, is cleared. A pending render is still made |
| `campaign_publications`, `campaign_scheduled_sends` | Who asked is cleared. One that waits does not go out: at its time it fails |
| `campaign_sends`, `campaign_send_recipients` | Who started the send, the account of the recipient and the id and key of their message are cleared, so a later report about it is ignored. The row stays as a number. Someone still waiting is left out |
| `discord_accounts`, `discord_held_roles`, `discord_given_roles` | Deleted in every edition (H43). A role still given in the current one stays without its owner until the worker takes it away in Discord, and is then deleted |
| Campaigns of a store review account | Deleted whole, with the files under `campaigns/<id>/` |
| `event_email_reminders` | `created_by` cleared |
| `data_subject_requests` | Person, reason, storage key and error cleared; the exported files deleted |
| `audit_log` | Rows about the person deleted. Their actions on others stay without actor, reason, request, address or device ([audit trail](../api/audit-trail.md)) |

## What stays

| Data | Why |
|---|---|
| `anonymous_participants` | A random subject with the verified minutes. Only after anonymizing |
| `anonymous_participant_editions` | The minutes of each edition of that subject |
| `anonymous_participant_fields` | The answers that the submitted form version marked for anonymous audit, with their form and field, and without the person or the response. Missing answers have no row |
| `scanner_revoked_badges`, `scanner_revoked_tickets` | A keyed digest of each retired code, per edition, without a link to the person. A scan that arrives late must never count for whoever has the badge next (A30, A45). The same code in another edition is not blocked |
| Final audit event | That an account was anonymized, the names of its visible roles and of the retained fields |

## Synthetic accounts

`is_test_account` marks fixture people, projects and anonymous subjects so that they never
enter statistics, exports or real audit data. `review_fixture_accounts` keeps the scenario
and loses the user, and the last sign-in. The projects and queues in `review_fixture_queues`
are deleted before the account. See [reviewer fixtures](./reviewer-fixtures.md).

## Outside the database

| Copy | What happens |
|---|---|
| Uploads, exports, photo and CV | Deleted before finalization, with retries |
| Google and Apple Wallet | Told to expire the pass. The copy on the phone and the provider's logs are theirs |
| Phones and browsers | Erased when the account is closed there. An offline scanner keeps its encrypted queue until it reconnects or is retired |
| Logs, analytics, backups, storage versions | Nothing here purges them. They need a retention policy in operations |
