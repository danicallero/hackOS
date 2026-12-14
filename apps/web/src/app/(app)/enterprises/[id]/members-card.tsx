"use client";

// Everyone tied to a company (H43, H46): its members, who all judge it, and
// outside judges without portal access.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { PageSection, RowList } from "@/components/common/page-section";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { UserAvatar } from "@/components/common/user-avatar";
import { UserPicker } from "@/components/common/user-picker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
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
  const [adding, setAdding] = useState(false);
  const base = `/api/enterprises/${enterpriseId}`;
  const addLabel = t(canManage ? "addMemberLabel" : "addJudgeLabel");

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
      afterRequest: () => {
        setSelectedUserId("");
        setAdding(false);
      },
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

  return (
    <PageSection
      prominent
      title={t("membersTitle")}
      anchor="enterprise-members"
      action={
        <>
          {canManage && (
            <IconButton variant="ghost" size="icon-sm" label={t("invitationManagement")} asChild>
              <Link href="/users/invites" aria-label={t("invitationManagement")}>
                <EnvelopeSimpleIcon aria-hidden="true" />
              </Link>
            </IconButton>
          )}
          <Button
            type="button"
            variant="link"
            size="sm"
            className="px-0"
            onClick={() => setAdding(true)}
          >
            {addLabel}
          </Button>
        </>
      }
    >
      <SectionRecords
        query={{ data, error, refetch }}
        failure={t("couldNotLoadMembers")}
        empty={<EmptyState inline className="py-3" title={t("noMembersAdded")} />}
      >
        {(people) => (
          <RowList>
            {people.map((person) => (
              <div key={person.userId} className="flex min-w-0 items-center gap-3 py-2.5">
                <UserAvatar
                  decorative
                  userId={person.userId}
                  name={fullName(person) || person.email}
                  image={null}
                  className="size-9"
                />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{fullName(person) || person.email}</span>
                    {person.external && <Badge variant="secondary">{t("judgeBadge")}</Badge>}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">{person.email}</p>
                </div>
                {(canManage || person.external) && (
                  <RowActions
                    actions={[
                      {
                        id: "remove",
                        label: `${t("remove")} ${fullName(person) || person.email}`,
                        icon: <XIcon aria-hidden="true" />,
                        disabled: busy,
                        onSelect: () => void remove(person),
                      },
                    ]}
                  />
                )}
              </div>
            ))}
          </RowList>
        )}
      </SectionRecords>
      {adding && (
        <Modal
          open
          onOpenChange={(open) => !open && !busy && setAdding(false)}
          title={addLabel}
          size="sm"
          footer={
            <Button
              disabled={busy || !selectedUserId}
              onClick={() => add(Number(selectedUserId))}
              loading={busy}
            >
              {t("addAction")}
            </Button>
          }
        >
          <UserPicker
            inDialog
            id={`enterprise-member-${enterpriseId}`}
            value={selectedUserId}
            onChange={setSelectedUserId}
            search={searchCandidates}
          />
        </Modal>
      )}
    </PageSection>
  );
}
