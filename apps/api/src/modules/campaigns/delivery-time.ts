/**
 * When a delivery goes out or went out. A failure keeps its day only while nobody has changed what
 * failed: after an edit it is a draft again, without a date.
 */
export const OUT_AT = `COALESCE(
  (SELECT s.created_at FROM campaign_sends s WHERE s.delivery_id = d.id),
  (SELECT last.send_at FROM (
     SELECT s.status, s.send_at, s.revision FROM campaign_scheduled_sends s
      WHERE s.delivery_id = d.id ORDER BY s.id DESC LIMIT 1) last
    WHERE last.status = 'scheduled' OR (last.status = 'failed' AND last.revision = d.revision)),
  (SELECT COALESCE(last.called_at, last.publish_at) FROM (
     SELECT p.status, p.called_at, p.publish_at, p.revision FROM campaign_publications p
      WHERE p.delivery_id = d.id ORDER BY p.id DESC LIMIT 1) last
    WHERE last.status <> 'canceled' AND (last.status <> 'failed' OR last.revision = d.revision)))`;
