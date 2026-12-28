-- H53: deletes the entries of the actions that are no longer audited (docs/audit-trail.md § What
-- stays out), so they do not bury the rest. Nothing reads them, and each one is still in its own
-- table or is of no use. The previous release may write a few more until it is replaced.

SET LOCAL hackos.audit_erasure = 'on';

DELETE FROM public.audit_log
 WHERE (entity_type, action) IN (
   ('event_config', 'tv_mode_changed'),
   ('event_config', 'tv_blocks_changed'),
   ('event_config', 'update'),
   ('queue_entry', 'notify_enter'),
   ('queue_entry', 'remind_waiting_room'),
   ('queue_entry', 'queue_clear'),
   ('queue_entry', 'queue_redraw'),
   ('presence', 'event_end_auto_exit'),
   ('wallet_pass', 'issued'),
   ('wallet_pass', 'voided'),
   ('wallet_operation', 'refresh_queued'),
   ('project', 'file_upload'),
   ('form_library', 'propose'),
   ('form_library', 'duplicates_dismissed'),
   ('help_topic', 'duplicates_dismissed'),
   ('university', 'duplicates_dismissed'),
   ('university_degree', 'duplicates_dismissed'),
   ('enterprise', 'stand_tag.labelled'),
   ('translation', 'reviewed'),
   ('user', 'removal_pin_static_available')
 );

-- The first judge to score for a room. Taking over from another judge stays.
DELETE FROM public.audit_log
 WHERE entity_type = 'room' AND action = 'take_scoring' AND before ->> 'scorerId' IS NULL;

-- Each team that a draw placed. The draw has its own entry, written in the same transaction, so with
-- the same time. Teams that somebody added by hand stay.
DELETE FROM public.audit_log team
 USING public.audit_log draw
 WHERE team.entity_type = 'queue_entry' AND team.action IN ('enqueue', 'queue_regenerate')
   AND draw.entity_type = 'queue_draw' AND draw.created_at = team.created_at;

SET LOCAL hackos.audit_erasure = 'off';
