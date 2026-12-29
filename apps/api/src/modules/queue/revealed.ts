/**
 * H45: what a team may know of a challenge it is entered in, mandatory ones included. A hidden one
 * stays secret until the team is told to come, because by then it has to know where to go.
 */
export const revealedToTeamSql = (challenge: string, entry: string) =>
  `(${challenge}.visibility = 'visible' OR ${challenge}.is_test_account
    OR COALESCE(${entry}.status IN ('called', 'in_room', 'presenting', 'completed')
                OR ${entry}.precalled_at IS NOT NULL, false))`;
