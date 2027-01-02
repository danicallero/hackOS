-- H61: a proposed category is saved with a capital first letter (lib/catalog-name.ts); this does the
-- same with the stored ones. A name that an organiser chose by renaming it stays as it is.
UPDATE help_topics t
   SET name = upper(left(name, 1)) || substr(name, 2)
 WHERE split_part(name, ' ', 1) ~ '^[[:lower:]][^[:upper:]]*$'
   AND NOT EXISTS (SELECT 1 FROM audit_log a
                    WHERE a.entity_type = 'help_topic' AND a.entity_id = t.id::text
                      AND a.action = 'renamed');
