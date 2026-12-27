"use client";

import type { CampaignAudiencePerson } from "@hackos/shared/campaign-audience";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useState } from "react";
import { ComboboxItem, ComboboxShell } from "@/components/common/combobox-shell";
import { ContextualError } from "@/components/common/contextual-error";
import { RowList } from "@/components/common/page-section";
import { userOptionLabel } from "@/components/common/user-picker";
import { CommandGroup } from "@/components/ui/command";
import { IconButton } from "@/components/ui/icon-button";
import { useDebouncedSearch } from "@/hooks/use-debounced-search";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { audienceApi, audiencePeopleKey } from "@/lib/campaign-audience";
import { useLocale } from "@/lib/i18n";
import { personName } from "@/lib/logistics";
import { useCan } from "@/lib/session";

const MIN_QUERY = 2;

/** Who these accounts are. Only an answer without one tells that it is closed or gone. */
function useChosenPeople(
  campaignId: number,
  userIds: readonly number[],
  known: readonly CampaignAudiencePerson[] = [],
) {
  const { t } = useLocale();
  const unknown = userIds.filter((id) => !known.some((person) => person.id === id));
  const { data, error, loading, reload } = useServerResource(
    audiencePeopleKey(campaignId, unknown),
    (signal) => audienceApi.people(campaignId, { ids: unknown.join(",") }, signal),
    { enabled: unknown.length > 0 },
  );
  const people = [...known, ...(data ?? [])];
  const find = (id: number) => people.find((other) => other.id === id);
  const nameOf = (id: number) => {
    const person = find(id);
    if (person) return personName({ ...person, userId: person.id }, t);
    if (data) return t("campaignAudienceGone");
    return t(error && !loading ? "campaignAudienceNotLoaded" : "loading");
  };
  return { people, nameOf, emailOf: (id: number) => find(id)?.email, error, loading, reload };
}

type ChosenPeople = ReturnType<typeof useChosenPeople>;

function PeopleError({ chosen }: { chosen: ChosenPeople }) {
  const { t } = useLocale();
  return (
    <ContextualError
      message={apiErrorText(chosen.error, t, t("couldNotLoadCampaignPeople"))}
      error={chosen.error}
      onRetry={() => void chosen.reload()}
      retrying={chosen.loading}
    />
  );
}

/** To read, for whoever may know who receives an email (H51). */
export function AudiencePeopleNames({
  campaignId,
  userIds,
}: {
  campaignId: number;
  userIds: readonly number[];
}) {
  const chosen = useChosenPeople(campaignId, userIds);
  if (chosen.error) return <PeopleError chosen={chosen} />;
  return (
    <span className="block text-muted-foreground wrap-anywhere">
      {userIds.map(chosen.nameOf).join(", ")}
    </span>
  );
}

/** People of an audience chosen one by one. Without the permission to send, only how many. */
export function AudiencePeople(props: {
  campaignId: number;
  label: string;
  userIds: number[];
  onChange: (userIds: number[]) => void;
  "aria-describedby"?: string;
}) {
  const { t } = useLocale();
  return useCan(CAPABILITIES.CAMPAIGNS_SEND) ? (
    <PeoplePicker {...props} />
  ) : (
    <p className="flex min-h-control items-center text-sm">
      {t("campaignAudiencePeople", { count: props.userIds.length })}
    </p>
  );
}

function PeoplePicker({
  campaignId,
  label,
  userIds,
  onChange,
  ...field
}: Parameters<typeof AudiencePeople>[0]) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [known, setKnown] = useState<readonly CampaignAudiencePerson[]>([]);
  const chosen = useChosenPeople(campaignId, userIds, known);
  const search = useDebouncedSearch(
    query,
    (q, signal) => audienceApi.people(campaignId, { q }, signal),
    { enabled: open, minLength: MIN_QUERY, retryKey: attempt },
  );
  const isAsking = query.trim().length >= MIN_QUERY;
  const found = isAsking ? (search.result ?? []) : [];

  function add(person: CampaignAudiencePerson) {
    setKnown([...chosen.people, person]);
    onChange([...userIds, person.id]);
    setQuery("");
    setOpen(false);
  }

  function remove(id: number) {
    setKnown(chosen.people);
    onChange(userIds.filter((other) => other !== id));
  }

  return (
    <div className="min-w-0 space-y-1">
      <ComboboxShell
        {...field}
        aria-label={label}
        open={open}
        onOpenChange={setOpen}
        label={null}
        current={null}
        placeholder={t("selectUserPlaceholder")}
        searchPlaceholder={t("searchUsersNameEmailPlaceholder")}
        query={query}
        onQueryChange={setQuery}
        loading={isAsking && !search.error && (search.loading || !search.result)}
        error={search.error ? t("couldNotSearchUsers") : null}
        onRetry={() => setAttempt((before) => before + 1)}
        empty={t(isAsking ? "noMatchingUsersPeriod" : "typeToSearchUsers")}
      >
        <CommandGroup>
          {found
            .filter(({ id }) => !userIds.includes(id))
            .map((person) => (
              <ComboboxItem key={person.id} value={String(person.id)} onSelect={() => add(person)}>
                {userOptionLabel(person)}
              </ComboboxItem>
            ))}
        </CommandGroup>
      </ComboboxShell>
      {chosen.error !== null && <PeopleError chosen={chosen} />}
      <RowList>
        {userIds.map((id) => (
          <div key={id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 py-1">
              <span className="block text-sm wrap-anywhere">{chosen.nameOf(id)}</span>
              <span className="block type-meta wrap-anywhere">{chosen.emailOf(id)}</span>
            </span>
            <IconButton
              variant="ghost"
              label={t("removeItemLabel", { name: chosen.nameOf(id) })}
              onClick={() => remove(id)}
            >
              <XIcon aria-hidden="true" />
            </IconButton>
          </div>
        ))}
      </RowList>
    </div>
  );
}
