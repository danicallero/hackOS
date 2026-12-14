"use client";

// Speakers and linked companies of a schedule item (H48/H59/H69): all are
// replace-all lists sent with the item itself, so they work the same in
// create and edit mode.

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useEffect, useState } from "react";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { BARE_FIELD, Row, RowGroup } from "@/components/common/form-rows";
import { GuestSpeakersField } from "@/components/common/guest-speakers-field";
import { IconButton } from "@/components/common/icon-button";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { UserAvatar } from "@/components/common/user-avatar";
import { type UserOption, UserPicker } from "@/components/common/user-picker";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type ScheduleSpeaker } from "@/lib/logistics";
import { listEnterprises } from "@/lib/queue";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary } from "@/lib/types";

/** What the speaker and company ids of a schedule item stand for. */
export function useScheduleLinks(initialSpeakers: ScheduleSpeaker[]) {
  const [picked, setPicked] = useState<Record<number, { name: string; avatarUrl: string | null }>>(
    () => Object.fromEntries(initialSpeakers.map((s) => [s.userId, s])),
  );
  const [enterprises, setEnterprises] = useState<EnterpriseSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listEnterprises()
      .then((list) => {
        if (!cancelled) setEnterprises(list);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    picked,
    setPicked,
    enterprises: enterprises ?? [],
    companiesAvailable: !failed && enterprises?.length !== 0,
  };
}

export function ScheduleLinksFields({
  speakerUserIds,
  guestSpeakers,
  enterpriseIds,
  links,
  onChange,
}: {
  speakerUserIds: number[];
  guestSpeakers: string[];
  enterpriseIds: number[];
  links: ReturnType<typeof useScheduleLinks>;
  onChange: (next: {
    speakerUserIds?: number[];
    guestSpeakers?: string[];
    enterpriseIds?: number[];
  }) => void;
}) {
  const { t } = useLocale();
  const { picked, setPicked, enterprises } = links;

  async function searchUsers(query: string): Promise<UserOption[]> {
    try {
      const r = await logisticsApi.scheduleOwnerCandidates(query);
      return r.users.filter((u) => !speakerUserIds.includes(u.id));
    } catch {
      toast.error(t("searchFailed"), t("toastFindUsers"));
      return [];
    }
  }

  const chosen = enterpriseIds.map((id) => ({
    id,
    name: enterprises.find((company) => company.id === id)?.name ?? String(id),
  }));

  return (
    <>
      <RowGroup title={t("scheduleSpeakersLabel")}>
        {speakerUserIds.length > 0 && (
          <SortableRows
            label={t("scheduleSpeakersLabel")}
            removeLabel={t("removeSpeakerAria")}
            ids={speakerUserIds}
            nameOf={(id) => picked[id]?.name ?? String(id)}
            leading={(id, name) => (
              <UserAvatar
                userId={id}
                name={name}
                image={picked[id]?.avatarUrl}
                className="size-6"
                decorative
              />
            )}
            onChange={(next) => onChange({ speakerUserIds: next })}
          />
        )}
        <Row icon={PlusIcon}>
          {/* Remount after each pick: UserPicker keeps its chosen user as the trigger label. */}
          <UserPicker
            key={speakerUserIds.length}
            inDialog
            value=""
            className={BARE_FIELD}
            search={searchUsers}
            placeholder={t("scheduleSpeakerPlaceholder")}
            onChange={(_, user) => {
              if (!user || speakerUserIds.includes(user.id)) return;
              const name = [user.name, user.surname].filter(Boolean).join(" ").trim() || user.email;
              setPicked((p) => ({ ...p, [user.id]: { name, avatarUrl: null } }));
              onChange({ speakerUserIds: [...speakerUserIds, user.id] });
            }}
          />
        </Row>
      </RowGroup>
      <GuestSpeakersField
        grouped
        value={guestSpeakers}
        onChange={(next) => onChange({ guestSpeakers: next })}
      />
      {links.companiesAvailable && (
        <RowGroup title={t("scheduleCompaniesLabel")}>
          {chosen.length > 0 && (
            <SortableRows
              label={t("scheduleCompaniesLabel")}
              removeLabel={t("remove")}
              ids={enterpriseIds}
              nameOf={(id) => chosen.find((company) => company.id === id)?.name ?? String(id)}
              onChange={(next) => onChange({ enterpriseIds: next })}
            />
          )}
          <Row icon={PlusIcon}>
            <EntityCombobox
              key={enterpriseIds.length}
              inDialog
              value=""
              className={BARE_FIELD}
              placeholder={t("scheduleCompaniesPlaceholder")}
              searchPlaceholder={t("scheduleCompaniesSearch")}
              options={enterprises.filter((company) => !enterpriseIds.includes(company.id))}
              getId={(company) => company.id}
              getLabel={(company) => company.name}
              onChange={(next) => {
                if (next) onChange({ enterpriseIds: [...enterpriseIds, Number(next)] });
              }}
            />
          </Row>
        </RowGroup>
      )}
    </>
  );
}

/** Chosen people or companies, in display order. */
function SortableRows({
  label,
  removeLabel,
  ids,
  nameOf,
  leading,
  onChange,
}: {
  label: string;
  removeLabel: string;
  ids: number[];
  nameOf: (id: number) => string;
  leading?: (id: number, name: string) => React.ReactNode;
  onChange: (ids: number[]) => void;
}) {
  const { t } = useLocale();
  const sensors = useSortableSensors();

  function move(from: number, to: number) {
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    move(ids.indexOf(Number(active.id)), ids.indexOf(Number(over.id)));
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids.map(String)} strategy={verticalListSortingStrategy}>
        {/* Bounded: a ceremony can have ~15 speakers; the list scrolls instead of growing the modal. */}
        <ul aria-label={label} className="max-h-64 divide-y overflow-y-auto border-b">
          {ids.map((id, index) => {
            const name = nameOf(id);
            return (
              <li key={id}>
                <SortableItem id={String(id)}>
                  {({ attributes, listeners }) => (
                    <div className="flex min-h-13 items-center gap-2 px-3">
                      <DragHandle
                        attributes={attributes}
                        listeners={listeners}
                        label={t("dragToReorderAria", { name })}
                      />
                      {leading?.(id, name)}
                      <span className="min-w-0 flex-1 truncate px-1 text-sm">{name}</span>
                      <IconButton
                        label={`${t("moveUp")}: ${name}`}
                        size="icon-sm"
                        variant="ghost"
                        disabled={index === 0}
                        onClick={() => move(index, index - 1)}
                      >
                        <ArrowUpIcon className="size-4" />
                      </IconButton>
                      <IconButton
                        label={`${t("moveDown")}: ${name}`}
                        size="icon-sm"
                        variant="ghost"
                        disabled={index === ids.length - 1}
                        onClick={() => move(index, index + 1)}
                      >
                        <ArrowDownIcon className="size-4" />
                      </IconButton>
                      <IconButton
                        label={`${removeLabel}: ${name}`}
                        size="icon-sm"
                        variant="ghost"
                        onClick={() => onChange(ids.filter((x) => x !== id))}
                      >
                        <XIcon className="size-4" />
                      </IconButton>
                    </div>
                  )}
                </SortableItem>
              </li>
            );
          })}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
