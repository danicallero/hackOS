import type { SortKey } from "@/components/common/data-table";
import { api } from "@/lib/api";
import type { InviteKind } from "@/lib/types";

export type InvitationSource = "email" | "user-link" | "enterprise-link";
export type InvitationStatus = "active" | "expired" | "used" | "withdrawn" | "exhausted";
export type InvitationStatusFilter = InvitationStatus | "all";
export type InvitationSort = "created" | "recipient" | "status" | "expires";

export interface InvitationEntry {
  source: InvitationSource;
  id: number;
  email: string | null;
  url: string | null;
  token: string;
  kind: InviteKind;
  enterpriseId: number | null;
  enterpriseName: string | null;
  applicationName: string | null;
  roleIds: number[];
  maxRedeems: number | null;
  redeemedCount: number;
  status: InvitationStatus;
  expiresAt: string | null;
  usedAt: string | null;
  usedByName: string | null;
  usedByEmail: string | null;
  createdAt: string;
  createdByName: string | null;
  redemptions: Array<{
    id: number;
    userId: number | null;
    email: string;
    name: string | null;
    redeemedAt: string;
    redeemedIp: string | null;
    redeemedUserAgent: string | null;
  }>;
}

export interface InvitationPage {
  items: InvitationEntry[];
  total: number;
  counts: Record<InvitationStatusFilter, number>;
}

export const INVITATIONS_PAGE_SIZE = 25;

export interface InvitationQuery {
  status: InvitationStatusFilter;
  q: string;
  sort: readonly SortKey[];
  offset: number;
}

const SORTABLE: readonly InvitationSort[] = ["created", "recipient", "status", "expires"];

/** No active column sort means the server's default: newest first. */
export function sortParams(sort: readonly SortKey[]): {
  sort: InvitationSort;
  dir: "asc" | "desc";
} {
  const key = sort[0];
  const id = SORTABLE.find((candidate) => candidate === key?.id);
  return key && id ? { sort: id, dir: key.dir } : { sort: "created", dir: "desc" };
}

export function invitationsKey(query: InvitationQuery) {
  return ["invites", "directory", query.status, query.q, query.sort, query.offset] as const;
}

/** GET /api/invites/directory — one page of emails and links with whole-list counts. */
export function listInvitations(query: InvitationQuery, signal?: AbortSignal) {
  return api.get<InvitationPage>("/api/invites/directory", {
    signal,
    query: {
      status: query.status,
      q: query.q || undefined,
      ...sortParams(query.sort),
      limit: INVITATIONS_PAGE_SIZE,
      offset: query.offset,
    },
  });
}

/** The offset of the last page, for when a mutation leaves the current one past the end. */
export function lastPageOffset(total: number, pageSize: number): number {
  return Math.max(0, Math.floor((total - 1) / pageSize) * pageSize);
}
