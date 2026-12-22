/**
 * Matches the API's scope: without invites:manage only sponsor links are visible (H8, H43, #929).
 */
export function invitationScope({
  canInvite,
  canManageSponsors,
}: {
  canInvite: boolean;
  canManageSponsors: boolean;
}): "all" | "sponsor" | null {
  if (canInvite) return "all";
  return canManageSponsors ? "sponsor" : null;
}
