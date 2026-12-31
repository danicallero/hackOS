/**
 * Machine-readable business reasons carried in an API error's `details.code`
 * (#996). The top-level `error.code` stays the generic class code
 * (`bad_request`, `conflict`…); clients branch on `details.code`, never on the
 * English `message`, which can be reworded at any time.
 */
export const ERROR_REASONS = {
  /** 409: a degree is referenced by a draft or submitted application (H12). */
  DEGREE_IN_USE: "degree_in_use",
  /** 409: the same Idempotency-Key is still being processed; retry shortly. */
  IDEMPOTENCY_IN_FLIGHT: "idempotency_in_flight",
  /** 409: the Idempotency-Key was reused with a different request. */
  IDEMPOTENCY_PAYLOAD_MISMATCH: "idempotency_payload_mismatch",
  /** 400: an offline scan's `scannedAt` is ahead of the server clock. */
  SCAN_TIMESTAMP_IN_FUTURE: "scan_timestamp_in_future",
  /** 409: the person already has a scan of this activity and nobody confirmed another (H25, H26). */
  SCAN_REPEAT_UNCONFIRMED: "scan_repeat_unconfirmed",
  /** 409: the scanned badge was revoked. */
  BADGE_REVOKED: "badge_revoked",
  /** 409: an offline scan expected one person but the badge belongs to another. */
  BADGE_OWNER_MISMATCH: "badge_owner_mismatch",
  /** 400: an availability interval starts before the hacking time (H62). */
  AVAILABILITY_BEFORE_WINDOW: "availability_before_window",
  AVAILABILITY_AFTER_WINDOW: "availability_after_window",
  /** 409: the scanned ticket was revoked. */
  TICKET_REVOKED: "ticket_revoked",
  /** 409: another judge is the scorer of the room (H36). */
  NOT_THE_SCORER: "not_the_scorer",
  /** 409: the challenge only uses the queue, so there is no sheet to fill in (H44). */
  JUDGED_WITHOUT_FORM: "judged_without_form",
  /** 409: a team member is busy in another judging room. */
  TEAM_MEMBER_BUSY: "team_member_busy",
  /** 409: the team is resting between rooms and nobody confirmed the call (H30, H37). */
  TEAM_RESTING: "team_resting",
  /** 400: schedule item ends at or before it starts. */
  SCHEDULE_ENDS_BEFORE_STARTS: "schedule_ends_before_starts",
  /** 409: certificates are not offered for this edition (#1083). */
  CERTIFICATE_NOT_AVAILABLE: "certificate_not_available",
  /** 409: attendance is awaiting staff review (#1083). */
  CERTIFICATE_REVIEW_REQUIRED: "certificate_review_required",
  /** 409: the type requires having presented a project (#1083). */
  CERTIFICATE_DEMO_REQUIRED: "certificate_demo_required",
  /** 409: verified venue hours are zero or below the threshold (#1083). */
  CERTIFICATE_HOURS_NOT_MET: "certificate_hours_not_met",
  /** 409: this type is only issued once the event has ended (#1083). */
  CERTIFICATE_EVENT_NOT_ENDED: "certificate_event_not_ended",
  /** 409: the type requires having presented to a specific jury (mandatory or chosen challenge) (#1083). */
  CERTIFICATE_DEMO_JURY_REQUIRED: "certificate_demo_jury_required",
  /** 409: the activities certificate has nothing to list: no scanned non-meal activity (#1083). */
  CERTIFICATE_NO_ACTIVITIES: "certificate_no_activities",
  /** 500: a stored certificate copy no longer matches its SHA-256 (#1083). */
  CERTIFICATE_COPY_CORRUPT: "certificate_copy_corrupt",
  /** 409: the GitHub repository is already linked to another project. */
  GITHUB_REPO_ALREADY_LINKED: "github_repo_already_linked",
  /** 404: the repository is not among the member's GitHub App installations. */
  GITHUB_REPO_NOT_AVAILABLE: "github_repo_not_available",
  /** 404: the schedule item does not exist. */
  SCHEDULE_ITEM_NOT_FOUND: "schedule_item_not_found",
  /** 503: no translation provider is configured on this deployment (H50). */
  TRANSLATION_UNAVAILABLE: "translation_unavailable",
  /** 503: the translation provider refused, timed out or answered nonsense (H50). */
  TRANSLATION_FAILED: "translation_failed",
  /** 409: the text or its translation changed since the reviewer opened it (H50). */
  TRANSLATION_CHANGED: "translation_changed",
  /** 400: this content is saved one whole language at a time (H50). */
  TRANSLATION_LANGUAGE_INCOMPLETE: "translation_language_incomplete",
  /** 409: a submitted project is frozen; the team withdraws the submission to edit. */
  PROJECT_FROZEN: "project_frozen",
  /** 403: projects are created, joined, edited, submitted and withdrawn only inside their window (H16, H19, H20). */
  PROJECT_WINDOW_CLOSED: "project_window_closed",
  /** 400: the event requires a linked GitHub repository to submit. */
  PROJECT_GITHUB_REQUIRED: "project_github_required",
  /** 400: a schedule audience names a role that is not an existing publicly visible role (H59). */
  SCHEDULE_AUDIENCE_ROLE_INVALID: "schedule_audience_role_invalid",
  /** 404: the schedule item is not a slot a company can claim (H68). */
  SPONSOR_SLOT_NOT_FOUND: "sponsor_slot_not_found",
  /** 409: another company holds the slot, or a held one is being turned back (H68). */
  SPONSOR_SLOT_TAKEN: "sponsor_slot_taken",
  /** 409: the company already holds as many slots as it may (H68). */
  SPONSOR_SLOT_LIMIT: "sponsor_slot_limit",
  SPONSOR_ACTIVITY_LIMIT: "sponsor_activity_limit",
  /** 403: the company does not hold the slot (H69). */
  SPONSOR_SLOT_NOT_YOURS: "sponsor_slot_not_yours",
  /** 403: a speaker account that does not belong to the company (H69). */
  SPONSOR_SLOT_SPEAKER_OUTSIDE: "sponsor_slot_speaker_outside",
  /** 400: a meal cannot be a sponsor slot (H68). */
  SPONSOR_SLOT_MEAL: "sponsor_slot_meal",
  SPONSOR_REFERENCE_SLOT: "sponsor_reference_slot",
  /** 404: no such activity of this company (H69). */
  SPONSOR_ACTIVITY_NOT_FOUND: "sponsor_activity_not_found",
  /** 409: the activity is placed in a slot (H68). */
  SPONSOR_ACTIVITY_PLACED: "sponsor_activity_placed",
  /** 400: an RSVP is asked of a role that is not an existing publicly visible one (H59). */
  RSVP_ROLE_INVALID: "rsvp_role_invalid",
  MENTOR_PROFILE_NOT_ELIGIBLE: "mentor_profile_not_eligible",
  ONBOARDING_STEP_REQUIRED: "onboarding_step_required",
  ONBOARDING_FACT_INCOMPLETE: "onboarding_fact_incomplete",
  RSVP_LOCKED: "rsvp_locked",
  NOT_ENTERPRISE_MEMBER: "not_enterprise_member",
  RSVP_PARTICIPANTS_EXCLUDED: "rsvp_participants_excluded",
  MEAL_PLAN_NOT_ELIGIBLE: "meal_plan_not_eligible",
  /** 403: help desk actions need `helpdesk:offer` or an accepted helper application (H61). */
  HELPER_NOT_ELIGIBLE: "helper_not_eligible",
  /** 409: a category in use cannot be deleted; merge it instead (H61). */
  TOPIC_IN_USE: "topic_in_use",
  /** 403: user management cannot publish a person's help desk profile; publishing is their own consent (H61). */
  HELPER_PUBLISH_OWN_CONSENT: "helper_publish_own_consent",
  /** 409: the person or team already has an open or claimed help request (H64). */
  HELP_REQUEST_ACTIVE: "help_request_active",
  /** 409: new help requests are only accepted inside the configured opening windows (H64). */
  HELPDESK_CLOSED: "helpdesk_closed",
  /** 409: another helper won the claim (H66). */
  HELP_REQUEST_ALREADY_CLAIMED: "help_request_already_claimed",
  /** 409: the help request is resolved or canceled. */
  HELP_REQUEST_CLOSED: "help_request_closed",
  /** 409: helpers cannot claim their own or their team's request. */
  HELP_REQUEST_NOT_CLAIMABLE: "help_request_not_claimable",
  /** 409: only the claiming helper can release a request. */
  HELP_REQUEST_NOT_CLAIMER: "help_request_not_claimer",
  /** 409: resolve needs a claimed request. */
  HELP_REQUEST_NOT_CLAIMED: "help_request_not_claimed",
  /** 409: a topic rename collides with another topic; merge instead (H61). */
  TOPIC_NAME_TAKEN: "topic_name_taken",
  /** 400: "Other" is a request flag, not a catalog topic (H61, H64). */
  TOPIC_RESERVED: "topic_reserved",
  /** 400: a referenced category does not exist. */
  TOPIC_UNKNOWN: "topic_unknown",
  /** 400: planned availability intervals overlap (H62). */
  AVAILABILITY_OVERLAP: "availability_overlap",
  /** 400: an availability interval is empty or longer than 24 hours (H62). */
  AVAILABILITY_INVALID: "availability_invalid",
  /** 409: the form is full; the response cannot be accepted (H11, H14). */
  CAPACITY_FULL: "capacity_full",
  /** 409: the decision was already sent to the applicant (H14). */
  ALREADY_SENT: "already_sent",
  /** 409: the response's status no longer allows this decision action (H14). */
  RESPONSE_STATUS_CHANGED: "response_status_changed",
  /** 404: the response, or its applicant's account, no longer exists (H14). */
  RESPONSE_NOT_FOUND: "response_not_found",
  /** 409: the pair of applications already has an open duplicate decision (H13). */
  DUPLICATE_CASE_EXISTS: "duplicate_case_exists",
  /** 409: the duplicate case was already answered or withdrawn (H13). */
  DUPLICATE_CASE_CLOSED: "duplicate_case_closed",
  /** 404: a library value was deleted or merged meanwhile (H12, H16, H61). */
  LIBRARY_VALUE_NOT_FOUND: "library_value_not_found",
  /** 400: the value that stays in a merge is also one of its sources (H12, H16, H61). */
  LIBRARY_MERGE_TARGET_SELECTED: "library_merge_target_selected",
  /** 409: only draft or in-review applications can be merged (H13). */
  DUPLICATE_MERGE_DECIDED: "duplicate_merge_decided",
  /** 409: a merge must keep the submission date of a submitted application (H13). */
  DUPLICATE_MERGE_SUBMISSION_REQUIRED: "duplicate_merge_submission_required",
  /** 404: the merge link is not valid (H13). */
  DUPLICATE_MERGE_INVALID: "duplicate_merge_invalid",
  /** 409: the merge was already answered or withdrawn (H13). */
  DUPLICATE_MERGE_CLOSED: "duplicate_merge_closed",
  /** 409: the merge link expired (H13). */
  DUPLICATE_MERGE_EXPIRED: "duplicate_merge_expired",
  /** 409: an application changed after the merge was proposed (H13). */
  DUPLICATE_MERGE_OUTDATED: "duplicate_merge_outdated",
  /** 409: the account to delete has event history; staff must handle it (H13, H54). */
  DUPLICATE_MERGE_NEEDS_STAFF: "duplicate_merge_needs_staff",
  /** 409: a removal needs one accepted application, or both with the same DNI (H13). */
  DUPLICATE_REMOVAL_NOT_APPLICABLE: "duplicate_removal_not_applicable",
  /** 404: the unsubscribe link was not issued by hackOS (H51). */
  UNSUBSCRIBE_LINK_INVALID: "unsubscribe_link_invalid",
  /** 409: the restored version has the same content as the record (H74). */
  VERSION_MATCHES_CURRENT: "version_matches_current",
  /** 409: a shared queue has one waiting room capacity, edited on the queue (H46). */
  QUEUE_CAPACITY_SHARED: "queue_capacity_shared",
  /** 409: the queues changed each time the places were drawn (H29). */
  QUEUE_DRAW_CHANGED: "queue_draw_changed",
  /** 409: another operator drew the places again first (H29). */
  QUEUE_DRAW_REPLACED: "queue_draw_replaced",
  /** 409: the places are fixed once a team has been called (H29). */
  QUEUE_DRAW_STARTED: "queue_draw_started",
  /** 409: the event is no longer as the judging plan saw it (H29). */
  JUDGING_PLAN_CHANGED: "judging_plan_changed",
  /** 409: a room with a team inside or at its door cannot change queue (H29). */
  JUDGING_PLAN_ROOM_BUSY: "judging_plan_room_busy",
  /** 409: the judging places were drawn, so the wish no longer counts (H20). */
  JUDGING_WISH_CLOSED: "judging_wish_closed",
  JUDGING_WISH_NOT_OPEN: "judging_wish_not_open",
  JUDGING_WISH_OPENS_TOO_LATE: "judging_wish_opens_too_late",
  /** 409: the room has no queue to hold teams for (H46). */
  ROOM_WITHOUT_QUEUE: "room_without_queue",
  /** 403: a company cannot change the public content of a visible challenge (H44). */
  CHALLENGE_VISIBLE_LOCKED: "challenge_visible_locked",
  /** 409: certificates require the challenge, named in `details.certificates` (H44, #1083). */
  CHALLENGE_REQUIRED_BY_CERTIFICATE: "challenge_required_by_certificate",
  /** 413: an upload is over its limit, given in `details.maxMb` (H12, H16, H28, H44). */
  FILE_TOO_LARGE: "file_too_large",
  /** 409: the company reached its representative limit; only the organisation can add more (H43). */
  REPRESENTATIVE_LIMIT_REACHED: "representative_limit_reached",
  /** 400: the email source has no text, image or button left to send (H52). */
  EMAIL_CONTENT_EMPTY: "email_content_empty",
  /** 400: the email source, or the email it makes, is over a size limit (H52). */
  EMAIL_CONTENT_TOO_LONG: "email_content_too_long",
  /** 400: the email source is nested too deeply or has too many elements (H52). */
  EMAIL_CONTENT_TOO_COMPLEX: "email_content_too_complex",
  /** 404: the edition has no file in that slot of its brand (#2138). */
  BRAND_FILE_NOT_FOUND: "brand_file_not_found",
  /** 400: the bytes are not a PNG or an SVG that can be read (#2138). */
  BRAND_FILE_UNSUPPORTED: "brand_file_unsupported",
  /** 400: an SVG that loads something from outside it, or whose styles could (#2138). */
  BRAND_FILE_REACHES_OUT: "brand_file_reaches_out",
  /** 400: not the proportions of the slot, which are in `details` (#2138). */
  BRAND_FILE_PROPORTIONS: "brand_file_proportions",
  /** 400: a PNG smaller than the slot, whose size is in `details` (#2138). */
  BRAND_FILE_TOO_SMALL: "brand_file_too_small",
  /** 400: not a TTF or an OTF that can be read, or a variable one (#2138). */
  BRAND_FONT_UNSUPPORTED: "brand_font_unsupported",
  /** 400: the font lacks some characters, which are in `details.characters` (#2138). */
  BRAND_FONT_INCOMPLETE: "brand_font_incomplete",
  /** 400: a text in one color over the other would be hard to read; `details.pairs` (#2138). */
  BRAND_COLORS_UNREADABLE: "brand_colors_unreadable",
  /** 400: `dark` is not darker than the colors in `details.colors` (#2138). */
  BRAND_DARK_TOO_LIGHT: "brand_dark_too_light",
  /** 404: no such campaign in the viewed edition (#1420). */
  CAMPAIGN_NOT_FOUND: "campaign_not_found",
  /** 409: an archived campaign is read-only until it is restored (#1420). */
  CAMPAIGN_ARCHIVED: "campaign_archived",
  /** 409: a template is copied, never approved or sent (#1420). */
  CAMPAIGN_IS_TEMPLATE: "campaign_is_template",
  /** 404: no such piece in this campaign (#1420). */
  CAMPAIGN_PIECE_NOT_FOUND: "campaign_piece_not_found",
  /** 404: the piece never had that version (#1420). */
  CAMPAIGN_PIECE_VERSION_NOT_FOUND: "campaign_piece_version_not_found",
  /** 409: an archived piece is read-only until it is restored (#1420). */
  CAMPAIGN_PIECE_ARCHIVED: "campaign_piece_archived",
  /** 409: someone saved another version since the one being edited (#1420). */
  CAMPAIGN_PIECE_CHANGED: "campaign_piece_changed",
  /** 400: only a piece of the `design` template has a design, and it always has one (#1420). */
  CAMPAIGN_PIECE_DESIGN: "campaign_piece_design",
  /** 404: no such image or video in this campaign (#1420). */
  CAMPAIGN_ASSET_NOT_FOUND: "campaign_asset_not_found",
  /** 400: the bytes are not a PNG, JPEG, WebP or MP4 that can be read (#1420). */
  CAMPAIGN_ASSET_UNSUPPORTED: "campaign_asset_unsupported",
  /** 409: a version of a piece or a delivery uses the file, so it can only be archived (#1420). */
  CAMPAIGN_ASSET_IN_USE: "campaign_asset_in_use",
  /** 400: too many files, or too heavy together, for one ZIP (#1420). */
  CAMPAIGN_DOWNLOAD_LIMIT: "campaign_download_limit",
  /** 409: the file shows a name its owner does not share now (H18, #1420). */
  CAMPAIGN_NAME_NOT_PUBLIC: "campaign_name_not_public",
  /** 409: approving it needs `confirmUnpublishedResult`; it tells a result not public yet (H60). */
  CAMPAIGN_RESULT_NOT_PUBLIC: "campaign_result_not_public",
  CAMPAIGN_COMPANY_NOT_PUBLIC: "campaign_company_not_public",
  /** 409: this version was written for another version of its template (#1420). */
  CAMPAIGN_TEMPLATE_CHANGED: "campaign_template_changed",
  /** 400: no template has the id this piece names (#1420). */
  CAMPAIGN_TEMPLATE_UNKNOWN: "campaign_template_unknown",
  /** 400: `details.problems` says what to fix, by language and field (#1420). */
  CAMPAIGN_RENDER_INVALID: "campaign_render_invalid",
  /** 409: `details.slots` says which files of the brand the piece uses and the edition lacks (#2138). */
  CAMPAIGN_BRAND_MISSING: "campaign_brand_missing",
  /** 409: `details.companies` says whose logo is missing or cannot be read (#2207). */
  CAMPAIGN_COMPANY_LOGO: "campaign_company_logo",
  /** 409: the piece would have more than `details.limit` companies (#2207). */
  CAMPAIGN_COMPANY_LIMIT: "campaign_company_limit",
  /** 404: no such render in this campaign (#1420). */
  CAMPAIGN_RENDER_NOT_FOUND: "campaign_render_not_found",
  /** 409: it already ended, so there is nothing to cancel (#1420). */
  CAMPAIGN_RENDER_FINISHED: "campaign_render_finished",
  /** 409: the caller has too many renders pending, up to `details.limit` (#1420). */
  CAMPAIGN_RENDER_LIMIT: "campaign_render_limit",
  /** 503: this deployment has no render worker; `details.missing` names the variables (#1420). */
  CAMPAIGN_RENDER_NOT_CONFIGURED: "campaign_render_not_configured",
  /** The next four are the `error` of a render, never an API answer (#1420). */
  CAMPAIGN_RENDER_UNAVAILABLE: "campaign_render_unavailable",
  CAMPAIGN_RENDER_FAILED: "campaign_render_failed",
  CAMPAIGN_RENDER_TIMEOUT: "campaign_render_timeout",
  CAMPAIGN_RENDER_REFUSED: "campaign_render_refused",
  /** 404: no such delivery in this campaign (#1420). */
  CAMPAIGN_DELIVERY_NOT_FOUND: "campaign_delivery_not_found",
  /** 409: it changed since the caller read it; `details.revision` is the current one (#1420). */
  CAMPAIGN_DELIVERY_CHANGED: "campaign_delivery_changed",
  /** 409: a canceled delivery is final (#1420). */
  CAMPAIGN_DELIVERY_CANCELED: "campaign_delivery_canceled",
  /** 409: only an approved delivery can go out (#1420). */
  CAMPAIGN_DELIVERY_NOT_APPROVED: "campaign_delivery_not_approved",
  /** 400: only a delivery of kind `email` has a subject and a body (H52, #1420). */
  CAMPAIGN_DELIVERY_NOT_EMAIL: "campaign_delivery_not_email",
  /** 409: `details.problems` says what stops it from going out (#1420). */
  CAMPAIGN_DELIVERY_NOT_READY: "campaign_delivery_not_ready",
  /** 400: `details.refused` has the positions of the addresses a test cannot go to (H54, #1420). */
  CAMPAIGN_EMAIL_TEST_RECIPIENT_REFUSED: "campaign_email_test_recipient_refused",
  /** 409: the images of a test are over `details.maxMb` together (#1420). */
  CAMPAIGN_EMAIL_TEST_TOO_HEAVY: "campaign_email_test_too_heavy",
  /** 403: an audience by application state, from someone who cannot read applications (H54, #1420). */
  CAMPAIGN_AUDIENCE_APPLICATION_FORBIDDEN: "campaign_audience_application_forbidden",
  /** 403: people added by hand to an audience, by someone who cannot send (H51, #1420). */
  CAMPAIGN_AUDIENCE_PEOPLE_FORBIDDEN: "campaign_audience_people_forbidden",
  /** 403: an audience of past editions, for someone without `campaigns:past-editions` (#2139). */
  CAMPAIGN_AUDIENCE_EDITIONS_FORBIDDEN: "campaign_audience_editions_forbidden",
  /** 400: an audience names a form, role, edition or person that cannot be used, listed in `details` (#1420). */
  CAMPAIGN_AUDIENCE_GROUP_UNAVAILABLE: "campaign_audience_group_unavailable",
  /** 409: its send already started, so it cannot change or be sent again (H52, #1420). */
  CAMPAIGN_DELIVERY_SENT: "campaign_delivery_sent",
  /** 409: the send would reach `details.recipients` people, not the confirmed ones (#1420). */
  CAMPAIGN_SEND_RECIPIENTS_CHANGED: "campaign_send_recipients_changed",
  /** 404: this delivery was never sent (#1420). */
  CAMPAIGN_SEND_NOT_FOUND: "campaign_send_not_found",
  /** 400: an email delivery has neither a post nor alternative texts (#1420). */
  CAMPAIGN_DELIVERY_NOT_SOCIAL: "campaign_delivery_not_social",
  /** 400: the provider has no such channel, or the caller cannot see it (#1420). */
  CAMPAIGN_CHANNEL_UNKNOWN: "campaign_channel_unknown",
  /** 400: the channel is not a forum with those tags (#1420). */
  CAMPAIGN_FORUM_TAG_UNKNOWN: "campaign_forum_tag_unknown",
  /** 400: a role the channel cannot notify, or a person who is not in the server (#1420). */
  CAMPAIGN_MENTION_UNKNOWN: "campaign_mention_unknown",
  /** 400: LinkedIn only finds people when the connected account administers a page (#1420). */
  CAMPAIGN_ACCOUNT_LOOKUP_REFUSED: "campaign_account_lookup_refused",
  /** 409: it has a schedule, which has to be canceled before anything else changes (#1420). */
  CAMPAIGN_DELIVERY_SCHEDULED: "campaign_delivery_scheduled",
  /** 400: a schedule for a time that is not in the future (#1420). */
  CAMPAIGN_SCHEDULE_PAST: "campaign_schedule_past",
  /** 400: a schedule more than `details.maxDays` away (#1420). */
  CAMPAIGN_SCHEDULE_TOO_FAR: "campaign_schedule_too_far",
  /** 404: this delivery has no such scheduled send (#1420). */
  CAMPAIGN_SCHEDULED_SEND_NOT_FOUND: "campaign_scheduled_send_not_found",
  /** 409: it started, failed or was canceled; `details.status` says which one (#1420). */
  CAMPAIGN_SEND_NOT_SCHEDULED: "campaign_send_not_scheduled",
  /** The next two are the `error` of a scheduled send, never an API answer (#1420). */
  CAMPAIGN_SCHEDULE_MISSED: "campaign_schedule_missed",
  CAMPAIGN_SCHEDULE_UNAUTHORIZED: "campaign_schedule_unauthorized",
  /** 503: `details.variable` is not set on this deployment (#1420). */
  SOCIAL_PROVIDER_NOT_CONFIGURED: "social_provider_not_configured",
  /** 503: `details.variable` is refused by the provider or belongs to another environment (#1420). */
  SOCIAL_PROVIDER_REFUSED: "social_provider_refused",
  /** 503: the social provider is down, asks to wait or answered nonsense (#1420). */
  SOCIAL_PROVIDER_UNAVAILABLE: "social_provider_unavailable",
  /** 503: the edition has not chosen its Discord server (#1420). */
  DISCORD_SERVER_NOT_CHOSEN: "discord_server_not_chosen",
  /** 400: the bot is not in that server (#1420). */
  DISCORD_SERVER_UNKNOWN: "discord_server_unknown",
  /** 400: the bot cannot give those roles, or something is still missing (H43, #1420). */
  DISCORD_ROLES_REFUSED: "discord_roles_refused",
  /** 400: Discord called this hackOS at its public address and got no good answer (H43, #1420). */
  DISCORD_CANNOT_REACH: "discord_cannot_reach",
  /** 400: Discord did not confirm the account, or it took too long (H43, #1420). */
  DISCORD_LINK_FAILED: "discord_link_failed",
  /** 409: the edition gives no roles in Discord (H43, #1420). */
  DISCORD_LINK_UNAVAILABLE: "discord_link_unavailable",
  /** Why a post was not published, only in a publication's `error` (#1420). */
  SOCIAL_CHANNEL_DISCONNECTED: "social_channel_disconnected",
  SOCIAL_CONTENT_REJECTED: "social_content_rejected",
  SOCIAL_PAYMENT_REQUIRED: "social_payment_required",
  SOCIAL_RATE_LIMITED: "social_rate_limited",
  /** 404: no such publication of this delivery (#1420). */
  CAMPAIGN_PUBLICATION_NOT_FOUND: "campaign_publication_not_found",
  /** 409: it started, ended or was canceled; `details.status` says which one (#1420). */
  CAMPAIGN_PUBLICATION_NOT_SCHEDULED: "campaign_publication_not_scheduled",
  /** 409: a person decides only while it is `unknown`; `details.status` (#1420). */
  CAMPAIGN_PUBLICATION_NOT_IN_DOUBT: "campaign_publication_not_in_doubt",
  /** 409: publishing again may duplicate it, and `details.risk` was not accepted (#1420). */
  CAMPAIGN_PUBLICATION_RISK: "campaign_publication_risk",
  /** In a publication's `error`: nothing was sent within the window after its time (#1420). */
  CAMPAIGN_PUBLICATION_MISSED: "campaign_publication_missed",
  /** In a publication's `error`: whoever chose its time cannot publish any more (H53, #1420). */
  CAMPAIGN_PUBLICATION_UNAUTHORIZED: "campaign_publication_unauthorized",
  /** In a publication's `error`: a person said that it was not published (#1420). */
  CAMPAIGN_PUBLICATION_DECLARED_FAILED: "campaign_publication_declared_failed",
  /** 409: it is not published, or its network does not let anybody change it (#1420). */
  CAMPAIGN_PUBLICATION_NOT_CORRECTABLE: "campaign_publication_not_correctable",
  /** 409: somebody corrected it since the caller looked, or is doing it now (#1420). */
  CAMPAIGN_PUBLICATION_CORRECTED: "campaign_publication_corrected",
  /** 409: somebody deleted the post on the network (#1420). */
  CAMPAIGN_PUBLICATION_GONE: "campaign_publication_gone",
} as const;

export type ErrorReason = (typeof ERROR_REASONS)[keyof typeof ERROR_REASONS];

/**
 * Per-field reasons of a failed application response validation, returned in
 * `details.fieldReasons` (field key → reason) next to the legacy
 * `details.fields` message map.
 */
export const FIELD_ERROR_REASONS = {
  REQUIRED: "required",
  INVALID_OPTION: "invalid_option",
  MUST_BE_NUMBER: "must_be_number",
  /** 400: the birth year makes the applicant younger than the minimum age. */
  BIRTH_YEAR_TOO_RECENT: "birth_year_too_recent",
  MUST_BE_BIRTH_YEAR: "must_be_birth_year",
  MUST_BE_PHONE: "must_be_phone",
  MUST_BE_BOOLEAN: "must_be_boolean",
  MUST_BE_ARRAY: "must_be_array",
  MUST_BE_STRING: "must_be_string",
  MUST_BE_UNIVERSITY_ID: "must_be_university_id",
  MUST_BE_DEGREE_ID: "must_be_degree_id",
  MUST_BE_CITY: "must_be_city",
  TOO_SHORT: "too_short",
  TOO_LONG: "too_long",
  INVALID_FORMAT: "invalid_format",
  TOO_SMALL: "too_small",
  TOO_LARGE: "too_large",
  TOO_FEW_SELECTED: "too_few_selected",
  TOO_MANY_SELECTED: "too_many_selected",
  MUST_CONTAIN_TEXT: "must_contain_text",
  MUST_NOT_CONTAIN_TEXT: "must_not_contain_text",
  INVALID_EMAIL: "invalid_email",
  INVALID_URL: "invalid_url",
  MUST_BE_IMAGE_LIST: "must_be_image_list",
  TOO_MANY_IMAGES: "too_many_images",
} as const;

export type FieldErrorReason = (typeof FIELD_ERROR_REASONS)[keyof typeof FIELD_ERROR_REASONS];

export function errorDetailsReason(details: unknown): string | null {
  const code = (details as { code?: unknown } | null | undefined)?.code;
  return typeof code === "string" ? code : null;
}

export function errorDetailsValues(details: unknown): Record<string, string> {
  const values = (details ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    [
      "maxMb",
      "maxFiles",
      "certificates",
      "variable",
      "width",
      "height",
      "maxDays",
      "characters",
    ].flatMap((name) =>
      ["number", "string"].includes(typeof values[name]) ? [[name, String(values[name])]] : [],
    ),
  );
}

/**
 * Localized copy (`common` namespace) per reason: clients render
 * `apiError_<reason>` instead of the English `message` (#1013). Add the entry
 * in all three locales when adding a reason that a user can trigger.
 */
export function errorReasonCopyKey(reason: string): string {
  return `apiError_${reason.toLowerCase()}`;
}

type StatusCopyKey =
  | "apiErrorSessionExpired"
  | "apiErrorForbidden"
  | "apiErrorRateLimited"
  | "apiErrorServer";

/**
 * The key in `copy`, the `common` namespace, of a failed API answer: its reason wins over its
 * status (#1013).
 */
export function apiErrorCopyKey<Copy extends Record<StatusCopyKey, string>>(
  status: number,
  reason: string | null,
  copy: Copy,
): keyof Copy | null {
  if (reason) {
    const key = errorReasonCopyKey(reason);
    if (key in copy) return key as keyof Copy;
  }
  if (status === 401) return "apiErrorSessionExpired";
  if (status === 403) return "apiErrorForbidden";
  if (status === 429) return "apiErrorRateLimited";
  return status >= 500 ? "apiErrorServer" : null;
}
