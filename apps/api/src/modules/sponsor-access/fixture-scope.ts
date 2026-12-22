// Enterprises have no fixture marker of their own; it is inherited from sponsor users or authored
// challenges. List and public queries share this boundary so a global operator cannot discover a
// fixture.
export const ENTERPRISE_HAS_SYNTHETIC = `(
  EXISTS (
    SELECT 1 FROM sponsors marker_sponsor
    JOIN users marker_user ON marker_user.id = marker_sponsor.user_id
    WHERE marker_sponsor.enterprise_id = e.id AND marker_user.is_test_account = true
  )
  OR EXISTS (
    SELECT 1 FROM sponsors marker_author
    JOIN challenges marker_challenge ON marker_challenge.author = marker_author.id
    WHERE marker_author.enterprise_id = e.id AND marker_challenge.is_test_account = true
  )
)`;
