import { useEffect, useState } from "react";
import { FilterMenu } from "@/components/filter-menu";
import { EmptyState } from "@/components/native-ui";
import { NoResultsState } from "@/components/no-results-state";
import { RequestFeedback } from "@/components/RequestFeedback";
import { canBrowseHelpDesk, filterHelpers, type HelperCard } from "@/lib/help-desk";
import { useLocale } from "@/lib/i18n";
import { useMeContext } from "@/lib/me-context";
import { seedPeople } from "@/lib/profile-seed";
import { useHelpResource } from "@/lib/use-help-resource";
import { AvatarStack } from "./avatar-stack";
import { HelpPage, HelpText } from "./primitives";
import { HelpRowsSkeleton } from "./row-skeleton";
import { HelperRow, HelpGroup } from "./rows";

/** H63: published helpers, searchable by name or category, available ones first (server order). */
export function HelpersScreen() {
  const { t } = useLocale();
  const { me } = useMeContext();
  const allowed = canBrowseHelpDesk(me?.capabilities ?? []);
  const result = useHelpResource<{ helpers: HelperCard[] }>(
    allowed ? "/api/helpdesk/helpers" : null,
  );
  const [query, setQuery] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [topicIds, setTopicIds] = useState<number[]>([]);
  const all = result.data?.helpers ?? [];
  // A helper's page opens on what this row already shows (H63, #935), from memory only.
  useEffect(() => {
    seedPeople(
      (result.data?.helpers ?? []).map((helper) => ({
        userId: helper.userId,
        displayName: helper.displayName,
        photoUrl: helper.photoUrl,
        headline: helper.headline,
        roleName: helper.visibleRoleName,
      })),
    );
  }, [result.data]);
  const helpers = result.data
    ? filterHelpers(all, { query, kinds: [], roles, topicIds })
    : undefined;
  // Roles and categories present in the list; the menu stays open while they are toggled.
  const roleOptions = [
    ...new Set(
      all.map((helper) => helper.visibleRoleName).filter((role): role is string => !!role),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const topicOptions = [
    ...new Map(all.flatMap((helper) => helper.topics).map((topic) => [topic.id, topic])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const active = roles.length > 0 || topicIds.length > 0;
  const toggle = <T,>(list: T[], value: T) =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  const filter = (
    <FilterMenu
      accessibilityLabel={t("scheduleFilter")}
      active={active}
      items={[
        ...roleOptions.map((role) => ({
          id: `role:${role}`,
          label: role,
          selected: roles.includes(role),
          section: t("helpFilterRole"),
        })),
        ...topicOptions.map((topic) => ({
          id: `topic:${topic.id}`,
          label: topic.name,
          selected: topicIds.includes(topic.id),
          section: t("helpFilterCategory"),
        })),
        ...(active ? [{ id: "clear", label: t("scheduleFilterClear"), selected: false }] : []),
      ]}
      onSelect={(id) => {
        if (id === "clear") {
          setRoles([]);
          setTopicIds([]);
        } else if (id.startsWith("role:")) {
          setRoles((list) => toggle(list, id.slice(5)));
        } else if (id.startsWith("topic:")) {
          setTopicIds((list) => toggle(list, Number(id.slice(6))));
        }
      }}
    />
  );
  return (
    <HelpPage
      title={t("helpHelpers")}
      fixedTitle
      refresh={() => result.load()}
      filter={allowed && all.length > 0 ? filter : undefined}
      search={allowed ? { placeholder: t("helpSearchHelpers"), onChange: setQuery } : undefined}
    >
      {!allowed ? (
        <HelpText>{t("helpNoAccess")}</HelpText>
      ) : (
        <>
          {result.loading && !result.data ? <HelpRowsSkeleton /> : null}
          <RequestFeedback error={result.error} onRetry={() => void result.load()} />
          {helpers?.length === 0 ? (
            all.length > 0 ? (
              <NoResultsState
                onClear={
                  active
                    ? () => {
                        setRoles([]);
                        setTopicIds([]);
                      }
                    : undefined
                }
              />
            ) : (
              <EmptyState icon="person.2" title={t("helpNoHelpers")} />
            )
          ) : null}
          {[
            { title: t("helpInside"), items: helpers?.filter((helper) => helper.present) ?? [] },
            { title: t("helpOutside"), items: helpers?.filter((helper) => !helper.present) ?? [] },
          ].map((group) =>
            group.items.length ? (
              <HelpGroup
                key={group.title}
                title={group.title}
                count={group.items.length}
                trailing={
                  <AvatarStack
                    people={group.items.map((helper) => ({
                      userId: helper.userId,
                      name: helper.displayName,
                      photoUrl: helper.photoUrl,
                    }))}
                  />
                }
              >
                {group.items.map((helper) => (
                  <HelperRow
                    key={helper.userId}
                    helper={helper}
                    href={{ pathname: "/help-desk/helper/[id]", params: { id: helper.userId } }}
                  />
                ))}
              </HelpGroup>
            ) : null,
          )}
        </>
      )}
    </HelpPage>
  );
}
