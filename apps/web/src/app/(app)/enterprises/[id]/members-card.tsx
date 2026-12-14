"use client";

// Everyone tied to a company (H43, H46): its members, who all judge it, and
// outside judges without portal access.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useCallback, useMemo, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SectionCard } from "@/components/common/section-card";
import { Spinner } from "@/components/common/spinner";
import { UserPicker } from "@/components/common/user-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { UserList } from "@/lib/types";
import { mutateMembership } from "./membership-mutation";

interface Person {
  userId: number;
  name: string | null;
  surname: string | null;
  email: string;
  /** Judges the company without belonging to it. */
  external: boolean;
}

function fullName(person: Person): string {
  return [person.name, person.surname].filter(Boolean).join(" ").trim();
}

export function MembersCard({
  enterpriseId,
  canManage,
}: {
  enterpriseId: number;
  /** `sponsors:manage`: without it, only outside judges can be removed. */
  canManage: boolean;
}) {
  const { t } = useLocale();
  const [selectedUserId, setSelectedUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/api/enterprises/${enterpriseId}`;
  const addLabel = t(canManage ? "addMemberLabel" : "addExternalLabel");

  const { data, error, refetch } = useLiveQuery(
    async () => (await api.get<{ judges: Person[] }>(`${base}/judges`)).judges,
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "people"] },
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
      title: addLabel,
    });
  }

  function remove(person: Person) {
    return mutateMembership({
      request: () =>
        api.delete(`${base}/${person.external ? "judges" : "members"}/${person.userId}`),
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
    <SectionCard variant="plain" bodyClassName="pt-0">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`enterprise-member-${enterpriseId}`}>{addLabel}</Label>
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
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{fullName(person) || person.email}</span>
                    {person.external && <Badge variant="secondary">{t("externalPerson")}</Badge>}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">{person.email}</p>
                </div>
                {(canManage || person.external) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => remove(person)}
                    loading={busy}
                  >
                    {t("remove")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}
