import { z } from "zod";
import { config } from "../../../config.js";

interface LinkAvailability {
  revoked_at: Date | null;
  expires_at: Date | null;
  max_redeems: number | null;
  redeemed_count: number;
}

export function inviteLinkIsExpired(link: LinkAvailability): boolean {
  return statusFor(link) !== "active";
}

export function inviteClaimUrl(token: string): string {
  return `${config.WEB_URL}/claim-account?token=${token}`;
}

const inviteLinkStatus = z.enum(["active", "expired", "exhausted", "withdrawn"]);

export const inviteLinkResponse = z.object({
  id: z.number(),
  token: z.string(),
  url: z.string(),
  maxRedeems: z.number().nullable(),
  redeemedCount: z.number(),
  remainingRedeems: z.number().nullable(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
  createdByName: z.string().nullable(),
  status: inviteLinkStatus,
  redemptions: z.array(
    z.object({
      id: z.number(),
      userId: z.number().nullable(),
      email: z.string(),
      name: z.string().nullable(),
      redeemedAt: z.string(),
      redeemedIp: z.string().nullable(),
      redeemedUserAgent: z.string().nullable(),
    }),
  ),
});

function statusFor(link: LinkAvailability, now = new Date()): z.infer<typeof inviteLinkStatus> {
  if (link.revoked_at !== null) return "withdrawn";
  if (link.max_redeems !== null && link.redeemed_count >= link.max_redeems) return "exhausted";
  if (link.expires_at !== null && link.expires_at <= now) return "expired";
  return "active";
}

export function remainingLinkRedeems(
  link: Pick<LinkAvailability, "max_redeems" | "redeemed_count">,
): number | null {
  return link.max_redeems === null ? null : Math.max(0, link.max_redeems - link.redeemed_count);
}

export function serializeInviteLink(
  row: Record<string, unknown>,
): z.infer<typeof inviteLinkResponse> {
  const link = {
    revoked_at: (row.revoked_at as Date | null) ?? null,
    expires_at: (row.expires_at as Date | null) ?? null,
    max_redeems: (row.max_redeems as number | null) ?? null,
    redeemed_count: Number(row.redeemed_count),
  };
  const redemptions = Array.isArray(row.redemptions) ? row.redemptions : [];
  return {
    id: Number(row.id),
    token: String(row.token),
    url: inviteClaimUrl(String(row.token)),
    maxRedeems: link.max_redeems,
    redeemedCount: link.redeemed_count,
    remainingRedeems: remainingLinkRedeems(link),
    expiresAt: link.expires_at?.toISOString() ?? null,
    revokedAt: link.revoked_at?.toISOString() ?? null,
    createdAt: (row.created_at as Date).toISOString(),
    createdByName: (row.created_by_name as string | null) ?? null,
    status: statusFor(link),
    redemptions: redemptions.map((redemption) => {
      const item = redemption as Record<string, unknown>;
      return {
        id: Number(item.id),
        userId: item.user_id == null ? null : Number(item.user_id),
        email: String(item.email),
        name: (item.name as string | null) ?? null,
        redeemedAt: new Date(item.redeemed_at as string).toISOString(),
        redeemedIp: (item.redeemed_ip as string | null) ?? null,
        redeemedUserAgent: (item.redeemed_user_agent as string | null) ?? null,
      };
    }),
  };
}
