-- DELTA(H43, #1420): Sponsor is one more role of hackOS (H8) in Discord. Who represents a company gets
-- it from the grant rules, so the pair without a role of hackOS is no longer needed. The column stays
-- nullable for the previous release, which can still write that pair while this one is deployed.

-- What finished editions chose is moved too.
SELECT set_config('hackos.edition_write_override', 'on', true);

UPDATE public.discord_role_pairs p SET hackos_role_id = r.id
  FROM public.roles r
 WHERE p.hackos_role_id IS NULL AND r.seed_key = 'sponsor' AND r.deleted_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.discord_role_pairs o
                    WHERE o.event_key = p.event_key AND o.hackos_role_id = r.id);

SELECT set_config('hackos.edition_write_override', '', true);
