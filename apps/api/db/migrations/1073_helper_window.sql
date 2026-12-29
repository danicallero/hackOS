-- H62: between which dates the support team can state its hours. Null follows the hacking, like the
-- dates of the projects do.
ALTER TABLE public.editions
  ADD COLUMN helpers_start_at timestamptz,
  ADD COLUMN helpers_end_at timestamptz;

-- Replaced in place, with the new columns last, because the previous release reads it meanwhile.
CREATE OR REPLACE VIEW public.edition_settings AS
SELECT event_key, is_current,
       CASE WHEN name_is_placeholder THEN NULL ELSE name END AS name,
       starts_at AS event_starts_at, ends_at AS event_ends_at,
       tagline, tagline_i18n, timezone, hacking_starts_at, hacking_ends_at, show_start_countdown,
       venue_name, venue_latitude, venue_longitude, wifi_ssid, wifi_password, tv_language,
       pass_front_fields, pass_back_fields, pass_field_labels, pass_field_visibility,
       presence_auto_entry_at, presence_certainty_window_minutes, require_sponsor_shirt_size,
       require_sponsor_dietary, require_staff_shirt_size, require_staff_dietary, shirt_sizes,
       meal_plan_cutoff_hours, helpdesk_event_access_only, project_drafts_open_at,
       project_submissions_close_at, project_draft_visibility, project_gallery_opens_at,
       project_gallery_audience, project_max_team_size, project_github_required,
       onboarding_config, onboarding_revision, helpers_start_at, helpers_end_at
  FROM public.editions;
