"use client";

// H43, H46: the UI removes outside links but never creates them.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/csr/EnvelopeSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useCallback, useId, useMemo, useState } from "react";
import { DisclosureButton, DisclosureRegion } from "@/components/common/disclosure-button";
import { EmptyState } from "@/components/common/empty-state";
import { PageSection, RowList } from "@/components/common/page-section";
import { PersonCell } from "@/components/common/person-cell";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { UserPicker } from "@/components/common/user-picker";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { LinkButton } from "@/components/ui/link-button";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/i18n";
import type { UserList } from "@/lib/types";
import { mutateMembership } from "./membership-mutation";
import { RepresentativeInvites } from "./representative-invites";

interface Person {
  userId: number;
  name: string | null;
  surname: string | null;
  email: string;
  external: boolean;
  photoUrl: string | null;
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
  canManage: boolean;
  /** H43: null is unlimited. */
  representativeLimit: number | null;
}) {
  const { t } = useLocale();
  const [selectedUserId, setSelectedUserId] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [invitesOpen, setInvitesOpen] = useState(false);
  const invitesId = useId();
  const addingId = useId();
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
            <LinkButton variant="ghost" href="/users?view=invites">
              <EnvelopeSimpleIcon aria-hidden="true" />
              {t("invitationManagement")}
            </LinkButton>
            <DisclosureButton open={adding} controls={addingId} onOpenChange={setAdding}>
              {addLabel}
            </DisclosureButton>
          </>
        ) : (
          <DisclosureButton open={invitesOpen} controls={invitesId} onOpenChange={setInvitesOpen}>
            {t("inviteLink")}
          </DisclosureButton>
        )
      }
    >
      <DisclosureRegion id={invitesId} open={!canManage && invitesOpen}>
        <RepresentativeInvites enterpriseId={enterpriseId} atLimit={atLimit} />
      </DisclosureRegion>
      <DisclosureRegion id={addingId} open={canManage && adding}>
        <form
          noValidate
          className="flex items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setMissing(!selectedUserId);
            if (selectedUserId && !busy) void add(Number(selectedUserId));
          }}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <UserPicker
              id={`enterprise-member-${enterpriseId}`}
              value={selectedUserId}
              onChange={(userId) => {
                setSelectedUserId(userId);
                setMissing(false);
              }}
              search={searchCandidates}
              disabled={busy}
              aria-required
              aria-invalid={missing || undefined}
              aria-describedby={missing ? `${addingId}-error` : undefined}
            />
            {missing && <FieldError id={`${addingId}-error`}>{t("fieldRequired")}</FieldError>}
          </div>
          <Button type="submit" variant="outline" loading={busy}>
            {addLabel}
          </Button>
        </form>
      </DisclosureRegion>
      {representativeLimit !== null && (
        <p className="type-meta text-muted-foreground min-h-4 tabular-nums">
          {data && t("representativeCount", { count: representatives, limit: representativeLimit })}
        </p>
      )}
      <SectionRecords
        query={{ data, error, refetch }}
        failure={t("couldNotLoadMembers")}
        empty={<EmptyState art="contacts" inline title={t("noMembersAdded")} />}
      >
        {(people) => (
          <RowList>
            {people.map((person) => (
              <div key={person.userId} className="list-row flex min-w-0 items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1 text-sm">
                  <PersonCell
                    size="md"
                    userId={person.userId}
                    name={fullName(person) || person.email}
                    image={person.photoUrl}
                    enlarge="control"
                    meta={person.email}
                  />
                </div>
                {(canManage || person.external) && (
                  <RowActions
                    menuLabel={t("rowActionsAria", { name: fullName(person) || person.email })}
                    actions={[
                      {
                        id: "remove",
                        label: t("toastRemoveMember"),
                        icon: <TrashIcon aria-hidden="true" />,
                        destructive: true,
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
    </PageSection>
  );
}
