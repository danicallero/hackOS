/** H24, H66: a request solved in person confirms both people were there, in any edition. */
export const HELP_CHECKPOINTS_SQL = `
  SELECT requester_id AS user_id, id, resolved_at, event_key FROM help_requests
   WHERE status = 'resolved' AND resolved_at IS NOT NULL AND requester_id IS NOT NULL
  UNION ALL
  SELECT claimed_by, id, resolved_at, event_key FROM help_requests
   WHERE status = 'resolved' AND resolved_at IS NOT NULL AND claimed_by IS NOT NULL`;
