"use client";

// Everyone tied to a company (H43, H46). Members judge its challenges by
// default, so outside people who only judge are listed here alongside them.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useCallback, useMemo, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SectionCard } from "@/components/common/section-card";
import { Spinner } from "@/components/common/spinner";
import { UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { UserList } from "@/lib/types";
import { mutateMembership } from "./membership-mutation";

interface Affiliate {
  userId: number;
  name: string | null;
  surname?: string | null;
  email: string;
}

interface Person extends Affiliate {
  /** Which of the two links ties them to the company; both are removed together. */
  member: boolean;
  roster: boolean;
}

function mergePeople(members: Affiliate[], roster: Affiliate[]): Person[] {
  const people = new Map<number, Person>();
  for (const row of members) people.set(row.userId, { ...row, member: true, roster: false });
  for (const row of roster) {
    const known = people.get(row.userId);
    people.set(row.userId, { ...row, member: known?.member ?? false, roster: true });
  }
  const label = (p: Person) => fullName(p) || p.email;
  return [...people.values()].sort((a, b) => label(a).localeCompare(label(b)));
}

function fullName(person: Affiliate): string {
  return [person.name, person.surname].filter(Boolean).join(" ").trim();
}

export function MembersCard({
  enterpriseId,
  canManage,
}: {
  enterpriseId: number;
  /** `sponsors:manage`: memberships are staff-only; reps manage who judges. */
  canManage: boolean;
}) {
  const { t } = useLocale();
  const [selectedUserId, setSelectedUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/api/enterprises/${enterpriseId}`;

  const { data, error, refetch } = useLiveQuery(
    async () => {
      const [members, roster] = await Promise.all([
        canManage
          ? api.get<{ members: Affiliate[] }>(`${base}/members`)
          : Promise.resolve({ members: [] }),
        api.get<{ judges: Affiliate[] }>(`${base}/judges`),
      ]);
      return mergePeople(members.members, roster.judges);
    },
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "people", canManage ? "all" : "roster"] },
  );

  const listed = useMemo(() => new Set((data ?? []).map((p) => p.userId)), [data]);
  const searchCandidates = useCallback(
    async (query: string) => {
      const { users } = await api.get<UserList>(`${base}/judge-candidates`, {
        query: { q: query.trim() || undefined, limit: Math.min(200, 20 + listed.size) },
      });
      return users.filter((user) => !listed.has(user.id)).slice(0, 20);
    },
    [base, listed],
  );

  function add(userId: number) {
    return mutateMembership({
      request: () => api.post(`${base}/${canManage ? "members" : "judges"}`, { userId }),
      refresh: refetch,
      afterRequest: () => setSelectedUserId(""),
      setBusy,
      t,
      success: t("userAffiliated"),
      failure: t("couldNotAddUser"),
      title: t("addMemberLabel"),
    });
  }

  function remove(person: Person) {
    return mutateMembership({
      request: async () => {
        if (person.member) await api.delete(`${base}/members/${person.userId}`);
        if (person.roster) await api.delete(`${base}/judges/${person.userId}`);
      },
      refresh: refetch,
      setBusy,
      t,
      success: t("affiliationRemoved"),
      failure: t("couldNotRemoveUser"),
      title: t("toastRemoveMember"),
    });
  }

  const transient = !(error instanceof ApiError) || error.status === 429 || error.status >= 500;

  return (
    <SectionCard variant="plain" className="max-w-2xl" bodyClassName="pt-0">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`enterprise-member-${enterpriseId}`}>{t("addMemberLabel")}</Label>
          <div className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <UserPicker
              id={`enterprise-member-${enterpriseId}`}
              value={selectedUserId}
              onChange={setSelectedUserId}
              search={searchCandidates}
            />
            <Button
              disabled={busy || !selectedUserId}
              onClick={() => add(Number(selectedUserId))}
              loading={busy}
            >
              {t("addAction")}
            </Button>
          </div>
        </div>

        {error ? (
          <ContextualError
            message={apiErrorText(error, t, t("couldNotLoadMembers"))}
            onRetry={transient ? () => void refetch() : undefined}
          />
        ) : data === null ? (
          <div className="flex justify-center py-6">
            <Spinner className="size-5" />
          </div>
        ) : data.length === 0 ? (
          <EmptyState inline title={t("noMembersAdded")} />
        ) : (
          <ul className="divide-border/60 divide-y">
            {data.map((person) => (
              <li key={person.userId} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{fullName(person) || person.email}</p>
                  <p className="text-muted-foreground truncate text-xs">{person.email}</p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => remove(person)}
                  loading={busy}
                >
                  {t("remove")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}
