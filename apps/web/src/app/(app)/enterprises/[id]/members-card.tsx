"use client";

// Everyone tied to a company (H43, H46). People linked from outside the company
// are listed so they can be removed; the UI does not create those links.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import Link from "next/link";
import { useCallback, useId, useMemo, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { PageSection, RowList } from "@/components/common/page-section";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { UserAvatar } from "@/components/common/user-avatar";
import { UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { UserList } from "@/lib/types";
import { cn } from "@/lib/utils";
import { mutateMembership } from "./membership-mutation";
import { RepresentativeInvites } from "./representative-invites";

interface Person {
  userId: number;
  name: string | null;
  surname: string | null;
  email: string;
  /** Linked to the company without belonging to it. */
  external: boolean;
}

function fullName(person: Person): string {
  return [person.name, person.surname].filter(Boolean).join(" ").trim();
}

export function MembersCard({
  enterpriseId,
  canManage,
  representativeLimit,
}: {
  enterpriseId: number;
  /** `sponsors:manage`: without it, only outside people can be removed. */
  canManage: boolean;
  /** H43: null is unlimited. */
  representativeLimit: number | null;
}) {
  const { t } = useLocale();
  const [selectedUserId, setSelectedUserId] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [invitesOpen, setInvitesOpen] = useState(false);
  const invitesId = useId();
  const base = `/api/enterprises/${enterpriseId}`;
  const addLabel = t("addMemberLabel");

  const { data, error, refetch } = useLiveQuery(
    async () => (await api.get<{ judges: Person[] }>(`${base}/judges`)).judges,
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { resourceKey: ["enterprise", enterpriseId, "people"] },
  );

  const listed = useMemo(() => new Set((data ?? []).map((p) => p.userId)), [data]);
  const representatives = data?.filter((person) => !person.external).length ?? 0;
  const atLimit = representativeLimit !== null && representatives >= representativeLimit;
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
      request: () => api.post(`${base}/members`, { userId }),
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
        canManage ? (
          <>
            <IconButton variant="ghost" label={t("invitationManagement")} asChild>
              <Link href="/users?view=invites" aria-label={t("invitationManagement")}>
                <EnvelopeSimpleIcon aria-hidden="true" />
              </Link>
            </IconButton>
            <Button type="button" variant="link" onClick={() => setAdding(true)}>
              {addLabel}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="link"
            aria-expanded={invitesOpen}
            aria-controls={invitesOpen ? invitesId : undefined}
            onClick={() => setInvitesOpen((open) => !open)}
          >
            {t("inviteLink")}
            <CaretDownIcon
              aria-hidden="true"
              className={cn("size-4 transition-transform", invitesOpen && "rotate-180")}
            />
          </Button>
        )
      }
    >
      {!canManage && invitesOpen && (
        <RepresentativeInvites id={invitesId} enterpriseId={enterpriseId} atLimit={atLimit} />
      )}
      {representativeLimit !== null && (
        <p className="type-meta text-muted-foreground min-h-4 tabular-nums">
          {data && t("representativeCount", { count: representatives, limit: representativeLimit })}
        </p>
      )}
      <SectionRecords
        query={{ data, error, refetch }}
        failure={t("couldNotLoadMembers")}
        empty={<EmptyState art="people" inline className="py-3" title={t("noMembersAdded")} />}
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
                  <p className="truncate type-label">{fullName(person) || person.email}</p>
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
      <Modal
        open={adding}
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
          id={`enterprise-member-${enterpriseId}`}
          value={selectedUserId}
          onChange={setSelectedUserId}
          search={searchCandidates}
        />
      </Modal>
    </PageSection>
  );
}
