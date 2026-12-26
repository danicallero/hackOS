"use client";

import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import Link from "next/link";
import { useMemo } from "react";
import { AvatarStack } from "@/components/common/avatar-stack";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import {
  ListPreview,
  PREVIEW_INLINE,
  PREVIEWED_ROW,
  usePreviewRow,
} from "@/components/common/list-preview";
import { Property, PropertyList } from "@/components/common/property-list";
import { SortableArea } from "@/components/common/sortable-area";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { roleSummary } from "@/lib/capability-presentation";
import { useLocale } from "@/lib/i18n";
import { grantRulesKey } from "@/lib/permissions-resources";
import type { RoleGrantRule, RoleSummary, UserListItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { rolePerson } from "./helpers";

/** H8: protected roles are pinned on top and never move. */
export function RoleList({
  roles,
  users,
  onReorder,
}: {
  roles: RoleSummary[];
  users: Map<number, UserListItem>;
  onReorder: (roleId: number, newPosition: number) => void;
}) {
  const { t } = useLocale();
  // A failed read only leaves out the "also gives" line; the Rules view reports it.
  const { data: rules } = useServerResource(grantRulesKey(), (signal) =>
    api.get<RoleGrantRule[]>("/api/role-grant-rules", { signal }),
  );
  const alsoGives = (roleId: number) =>
    (rules ?? [])
      .filter((r) => r.sourceRoleId === roleId && r.enabled && r.action === "grant")
      .filter((r) => r.enterpriseId === null)
      .map((r) => r.roleName);
  const protectedRoles = useMemo(() => roles.filter((r) => r.isProtected), [roles]);
  const sortable = useMemo(
    () => [...roles].filter((r) => !r.isProtected).sort((a, b) => b.position - a.position),
    [roles],
  );

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const fromIndex = sortable.findIndex((r) => String(r.id) === String(active.id));
    const toIndex = sortable.findIndex((r) => String(r.id) === String(over.id));
    if (fromIndex === -1 || toIndex === -1) return;
    const reordered = arrayMove(sortable, fromIndex, toIndex);
    const newPosition = computeNewPosition(reordered, toIndex);
    if (newPosition === null) return;
    onReorder(reordered[toIndex].id, newPosition);
  }

  return (
    <ListPreview
      label={t("roleDetailsTitle")}
      items={[...protectedRoles, ...sortable]}
      getKey={(role) => String(role.id)}
      header={
        <>
          <span className="w-8 shrink-0" />
          <span className="min-w-0 flex-1">{t("name")}</span>
          <span className="w-20 shrink-0 text-right">{t("membersTitle")}</span>
        </>
      }
      title={(role) => role.name}
      renderPreview={(role) => (
        <RolePreview role={role} alsoGives={alsoGives(role.id)} users={users} />
      )}
    >
      <div className="divide-border divide-y">
        {protectedRoles.map((role) => (
          <RoleRow key={role.id} role={role} alsoGives={alsoGives(role.id)} locked />
        ))}
        <SortableArea onDragEnd={handleDragEnd}>
          <SortableContext
            items={sortable.map((r) => String(r.id))}
            strategy={verticalListSortingStrategy}
          >
            {sortable.map((role) => (
              <SortableItem key={role.id} id={String(role.id)}>
                {({ attributes, listeners }) => (
                  <RoleRow
                    role={role}
                    alsoGives={alsoGives(role.id)}
                    dragHandle={
                      <DragHandle
                        attributes={attributes}
                        listeners={listeners}
                        label={t("dragToReorderAria", { name: role.name })}
                      />
                    }
                  />
                )}
              </SortableItem>
            ))}
          </SortableContext>
        </SortableArea>
      </div>
    </ListPreview>
  );
}

function RolePreview({
  role,
  alsoGives,
  users,
}: {
  role: RoleSummary;
  alsoGives: string[];
  users: Map<number, UserListItem>;
}) {
  const { t } = useLocale();
  const yesNo = (value: boolean) => t(value ? "booleanYes" : "booleanNo");
  const people = role.memberIds.map((id) => rolePerson(id, users, t));
  return (
    <>
      <p className="text-sm text-pretty">{roleSummary(role.capabilities, t)}</p>
      <PropertyList title={t("roleDetailsTitle")} fold={false}>
        {alsoGives.length > 0 && (
          <Property label={t("roleAlsoGivesLabel")}>{alsoGives.join(", ")}</Property>
        )}
        <Property label={t("membersTitle")}>
          {people.length > 0 ? (
            <AvatarStack people={people} label={t("membersTitle")} max={8} className="-my-1" />
          ) : (
            t("noMembersYetPeriod")
          )}
        </Property>
        <Property label={t("eventAccessProperty")}>{yesNo(role.eventAccess)}</Property>
        <Property label={t("roleVisibleProperty")}>{yesNo(role.isVisible)}</Property>
      </PropertyList>
    </>
  );
}

function RoleRow({
  role,
  alsoGives,
  dragHandle,
  locked,
}: {
  role: RoleSummary;
  alsoGives: string[];
  dragHandle?: React.ReactNode;
  locked?: boolean;
}) {
  const { t } = useLocale();
  const preview = usePreviewRow(String(role.id));
  return (
    <div
      {...preview}
      className={cn("list-row group flex min-h-10 items-center gap-1", PREVIEWED_ROW)}
    >
      <span className="flex w-8 shrink-0 justify-center">{dragHandle}</span>
      <Link
        href={`/permissions/${role.id}`}
        className="row-target flex min-h-10 min-w-0 flex-1 items-center gap-1 py-2"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="type-label wrap-anywhere">{role.name}</span>
            {locked && <span className="shrink-0 type-meta">{t("systemRoleBadge")}</span>}
          </span>
          <span className={cn("min-w-0 type-meta text-pretty", PREVIEW_INLINE)}>
            {roleSummary(role.capabilities, t)}
            {alsoGives.length > 0 && (
              <span className="block">{t("roleAlsoGives", { roles: alsoGives.join(", ") })}</span>
            )}
          </span>
        </span>
        <span className="text-muted-foreground w-20 shrink-0 text-right text-sm tabular-nums">
          {role.memberIds.length}
        </span>
      </Link>
    </div>
  );
}

/**
 * Returns null when adjacent positions leave no integer room, so the move is refused instead of
 * colliding.
 */
function computeNewPosition(reordered: RoleSummary[], toIndex: number): number | null {
  const above = reordered[toIndex - 1];
  const below = reordered[toIndex + 1];
  if (!above && !below) return null;
  if (!above) return below.position + 100;
  if (!below) return above.position - 100;
  const mid = Math.floor((above.position + below.position) / 2);
  if (mid === above.position || mid === below.position) return null;
  return mid;
}
