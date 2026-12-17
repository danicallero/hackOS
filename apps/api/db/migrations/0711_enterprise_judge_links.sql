-- DELTA(H46): every company member judges it; `enterprise_judges` only holds
-- outside judges, who get no portal access.
CREATE VIEW enterprise_judge_links AS
SELECT enterprise_id,
       user_id,
       bool_or(member) AS member,
       min(added_at) AS added_at,
       max(added_by) AS added_by
  FROM (
    SELECT enterprise_id, user_id, true AS member, joined_at AS added_at, NULL::integer AS added_by
      FROM sponsors
     WHERE user_id IS NOT NULL
    UNION ALL
    SELECT enterprise_id, user_id, false, added_at, added_by
      FROM enterprise_judges
  ) links
 GROUP BY enterprise_id, user_id;
