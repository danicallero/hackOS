"use client";

// Which Live Activity kinds exist, which roles see each one, whether it is on
// and their priority (#966, H8): list position is priority, highest first, and
// only the top `maxConcurrent` a person qualifies for are shown at once. The
// PUT replaces the whole configuration.

import { closestCenter, DndContext, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import {
  LIVE_ACTIVITY_LEAD_MINUTES_MAX,
  LIVE_ACTIVITY_LEAD_MINUTES_MIN,
  LIVE_ACTIVITY_MAX_CONCURRENT_MAX,
  LIVE_ACTIVITY_MAX_CONCURRENT_MIN,
  LIVE_ACTIVITY_TIMING_KEYS,
  LIVE_ACTIVITY_TIMING_RANGES,
  type LiveActivityConfigKind,
  type LiveActivityKindSetting,
  type LiveActivitySettings,
  type LiveActivityTimingKey,
} from "@hackos/shared/live-activities";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { useState } from "react";
import { DragHandle, SortableItem } from "@/components/common/drag-handle";
import { FieldRow, RowGroup } from "@/components/common/form-rows";
import { IconButton } from "@/components/common/icon-button";
import { PlainButton } from "@/components/common/plain-button";
import { AnnotatedSection } from "@/components/common/settings-layout";
import { SkeletonRows } from "@/components/common/skeletons";
import { useSortableSensors } from "@/components/common/use-sortable-sensors";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { capabilityTitle } from "@/lib/capability-presentation";
import { type MessageKey, type Translate, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { SettingsLoadState } from "./settings-load-state";
import { TimingField } from "./timing-field";
import { useSettingsDraft } from "./use-settings-draft";

const PATH = "/api/live-activities/settings";

type LiveActivityRole = LiveActivitySettings["roles"][number];

const MAX_CONCURRENT_OPTIONS = Array.from(
  { length: LIVE_ACTIVITY_MAX_CONCURRENT_MAX - LIVE_ACTIVITY_MAX_CONCURRENT_MIN + 1 },
  (_, i) => LIVE_ACTIVITY_MAX_CONCURRENT_MIN + i,
);

const KIND_COPY: Record<LiveActivityConfigKind, { name: MessageKey; description: MessageKey }> = {
  activity: { name: "liveActivityKindActivity", description: "liveActivityKindActivityDesc" },
  attendee_activity: {
    name: "liveActivityKindAttendeeActivity",
    description: "liveActivityKindAttendeeActivityDesc",
  },
  queue: { name: "liveActivityKindQueue", description: "liveActivityKindQueueDesc" },
  deadline: { name: "liveActivityKindDeadline", description: "liveActivityKindDeadlineDesc" },
  accreditation: {
    name: "liveActivityKindAccreditation",
    description: "liveActivityKindAccreditationDesc",
  },
};

type DraftKind = Pick<
  LiveActivityKindSetting,
  "kind" | "enabled" | "roleIds" | "requiredCapability"
>;
interface Draft {
  maxConcurrent: number;
  /** Minutes before a schedule item starts; null while the field is empty or out of range. */
  leadMinutes: number | null;
  /** Deadline and accreditation windows; null while a field is empty or out of range. */
  timings: Record<LiveActivityTimingKey, number | null>;
  kinds: DraftKind[];
}

/** The timing fields each kind's editor shows. */
const KIND_TIMINGS: Partial<Record<LiveActivityConfigKind, LiveActivityTimingKey[]>> = {
  deadline: ["deadlineLead", "deadlineClosing"],
  accreditation: ["accreditationLead", "accreditationTail"],
};

const TIMING_LABELS: Record<LiveActivityTimingKey, MessageKey> = {
  deadlineLead: "liveActivityTimingDeadlineLead",
  deadlineClosing: "liveActivityTimingDeadlineClosing",
  accreditationLead: "liveActivityTimingAccreditationLead",
  accreditationTail: "liveActivityTimingAccreditationTail",
};

const TIMING_HINTS: Partial<Record<LiveActivityTimingKey, MessageKey>> = {
  deadlineLead: "liveActivityTimingDeadlineLeadHint",
};

function toDraft(settings: LiveActivitySettings): Draft {
  return {
    maxConcurrent: settings.maxConcurrent,
    leadMinutes: settings.leadMinutes,
    timings: Object.fromEntries(
      LIVE_ACTIVITY_TIMING_KEYS.map((key) => [key, settings.timings[key].value]),
    ) as Draft["timings"],
    kinds: [...settings.kinds]
      .sort((a, b) => a.priority - b.priority)
      .map(({ kind, enabled, roleIds, requiredCapability }) => ({
        kind,
        enabled,
        roleIds: [...roleIds].sort((a, b) => a - b),
        requiredCapability,
      })),
  };
}

/** PUT body: array order is priority (0 = highest), every kind exactly once. */
function toPayload(draft: Draft) {
  return {
    maxConcurrent: draft.maxConcurrent,
    leadMinutes: draft.leadMinutes,
    timings: draft.timings,
    kinds: draft.kinds.map(({ kind, enabled, roleIds }) => ({ kind, enabled, roleIds })),
  };
}

const samePayload = (a: Draft, b: Draft) =>
  JSON.stringify(toPayload(a)) === JSON.stringify(toPayload(b));

export function useLiveActivities(enabled: boolean) {
  const resource = useServerResource(
    [PATH],
    (signal) => api.get<LiveActivitySettings>(PATH, { signal }),
    { enabled },
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], resource.reload);

  return useSettingsDraft<LiveActivitySettings, Draft>({
    resource,
    toDraft,
    isSame: samePayload,
    isInvalid: (draft) =>
      draft.leadMinutes === null ||
      LIVE_ACTIVITY_TIMING_KEYS.some((key) => draft.timings[key] === null),
    write: (draft) => api.put<LiveActivitySettings>(PATH, toPayload(draft)),
    titleKey: "liveActivitiesTitle",
    saveErrorKey: "couldNotSaveLiveActivities",
  });
}

export function LiveActivitiesSection({ state }: { state: ReturnType<typeof useLiveActivities> }) {
  const { t } = useLocale();
  const sensors = useSortableSensors();
  const [open, setOpen] = useState<ReadonlySet<LiveActivityConfigKind>>(new Set());
  const { draft, data, update } = state;

  if (!draft || !data) {
    return (
      <AnnotatedSection title={t("liveActivitiesTitle")}>
        <SettingsLoadState
          error={state.error}
          errorKey="couldNotLoadLiveActivities"
          onRetry={state.reload}
        >
          <SkeletonRows rows={4} compact />
        </SettingsLoadState>
      </AnnotatedSection>
    );
  }

  const updateKind = (kind: LiveActivityConfigKind, patch: Partial<DraftKind>) =>
    update((current) => ({
      ...current,
      kinds: current.kinds.map((k) => (k.kind === kind ? { ...k, ...patch } : k)),
    }));

  const move = (kind: LiveActivityConfigKind, toIndex: number) =>
    update((current) => {
      const from = current.kinds.findIndex((k) => k.kind === kind);
      if (from === -1 || toIndex < 0 || toIndex >= current.kinds.length || from === toIndex) {
        return current;
      }
      return { ...current, kinds: arrayMove(current.kinds, from, toIndex) };
    });

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!draft || !over || active.id === over.id) return;
    const toIndex = draft.kinds.findIndex((k) => k.kind === over.id);
    if (toIndex !== -1) move(active.id as LiveActivityConfigKind, toIndex);
  }

  const toggleOpen = (kind: LiveActivityConfigKind) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(kind)) next.add(kind);
      return next;
    });

  return (
    <AnnotatedSection title={t("liveActivitiesTitle")}>
      <div className="min-w-0 space-y-4">
        <RowGroup>
          <FieldRow id="live-activities-max" label={t("liveActivitiesMaxConcurrent")}>
            <Select
              value={String(draft.maxConcurrent)}
              onValueChange={(value) =>
                update((current) => ({ ...current, maxConcurrent: Number(value) }))
              }
            >
              <SelectTrigger id="live-activities-max" className="w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MAX_CONCURRENT_OPTIONS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldRow>
          <TimingField
            id="live-activities-lead"
            label={t("liveActivitiesLeadMinutes")}
            value={draft.leadMinutes}
            defaultValue={data.defaultLeadMinutes}
            min={LIVE_ACTIVITY_LEAD_MINUTES_MIN}
            max={LIVE_ACTIVITY_LEAD_MINUTES_MAX}
            onChange={(leadMinutes) => update((current) => ({ ...current, leadMinutes }))}
          />
        </RowGroup>
        <RowGroup title={t("priorityLabel")}>
          <ul className="divide-y" aria-label={t("liveActivitiesTitle")}>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={draft.kinds.map((k) => k.kind)}
                strategy={verticalListSortingStrategy}
              >
                {draft.kinds.map((setting, index) => (
                  <KindRow
                    key={setting.kind}
                    setting={setting}
                    index={index}
                    count={draft.kinds.length}
                    open={open.has(setting.kind)}
                    roles={data.roles}
                    timings={draft.timings}
                    timingSettings={data.timings}
                    onToggleOpen={() => toggleOpen(setting.kind)}
                    onTimingChange={(key, value) =>
                      update((current) => ({
                        ...current,
                        timings: { ...current.timings, [key]: value },
                      }))
                    }
                    onChange={(patch) => updateKind(setting.kind, patch)}
                    onMove={(toIndex) => move(setting.kind, toIndex)}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </ul>
        </RowGroup>
      </div>
    </AnnotatedSection>
  );
}

/** Role names in the roles manager's order (highest position first). */
function roleSummary(roleIds: number[], roles: LiveActivityRole[], t: Translate): string {
  const selected = new Set(roleIds);
  const names = roles.filter((r) => selected.has(r.id)).map((r) => r.name);
  if (names.length === 0) return t("liveActivityNoRoles");
  if (names.length === roles.length) return t("liveActivityAllRoles");
  return names.join(", ");
}

function KindRow({
  setting,
  index,
  count,
  open,
  roles,
  timings,
  timingSettings,
  onToggleOpen,
  onTimingChange,
  onChange,
  onMove,
}: {
  setting: DraftKind;
  index: number;
  count: number;
  open: boolean;
  roles: LiveActivityRole[];
  timings: Draft["timings"];
  timingSettings: LiveActivitySettings["timings"];
  onToggleOpen: () => void;
  onTimingChange: (key: LiveActivityTimingKey, value: number | null) => void;
  onChange: (patch: Partial<DraftKind>) => void;
  onMove: (toIndex: number) => void;
}) {
  const { t } = useLocale();
  const name = t(KIND_COPY[setting.kind].name);
  const id = `live-activity-${setting.kind}`;
  const selectedRoles = new Set(setting.roleIds);

  function toggleRole(roleId: number, checked: boolean) {
    const next = new Set(selectedRoles);
    if (checked) next.add(roleId);
    else next.delete(roleId);
    onChange({ roleIds: [...next].sort((a, b) => a - b) });
  }

  return (
    <SortableItem id={setting.kind}>
      {({ attributes, listeners }) => (
        <li>
          <div className="flex items-center gap-2 px-2 pr-4">
            <DragHandle
              attributes={attributes}
              listeners={listeners}
              label={t("dragToReorderAria", { name })}
            />
            <span className="w-4 shrink-0 text-center text-muted-foreground text-xs tabular-nums">
              {index + 1}
            </span>
            <PlainButton
              type="button"
              onClick={onToggleOpen}
              aria-expanded={open}
              aria-controls={open ? `${id}-editor` : undefined}
              className="flex min-h-13 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 rounded-control py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              <span className="min-w-0">
                <span
                  className={cn(
                    "block truncate type-label",
                    !setting.enabled && "text-muted-foreground",
                  )}
                >
                  {name}
                </span>
                <span className="block truncate text-muted-foreground text-xs">
                  {roleSummary(setting.roleIds, roles, t)}
                </span>
              </span>
              <CaretDownIcon
                aria-hidden="true"
                className={cn("size-4 shrink-0 text-muted-foreground", open && "rotate-180")}
              />
            </PlainButton>
            <Switch
              checked={setting.enabled}
              onCheckedChange={(enabled) => onChange({ enabled })}
              aria-label={t("liveActivityEnableAria", { name })}
            />
          </div>
          {open && (
            <div id={`${id}-editor`} className="space-y-4 border-t py-3">
              <p className="px-4 text-muted-foreground text-sm">
                {t(KIND_COPY[setting.kind].description)}
              </p>
              {KIND_TIMINGS[setting.kind] && (
                <div>
                  {KIND_TIMINGS[setting.kind]?.map((key) => {
                    const hint = TIMING_HINTS[key];
                    return (
                      <TimingField
                        key={key}
                        id={`live-activity-timing-${key}`}
                        label={t(TIMING_LABELS[key])}
                        hint={hint ? t(hint) : undefined}
                        value={timings[key]}
                        defaultValue={timingSettings[key].default}
                        min={LIVE_ACTIVITY_TIMING_RANGES[key].min}
                        max={LIVE_ACTIVITY_TIMING_RANGES[key].max}
                        onChange={(value) => onTimingChange(key, value)}
                      />
                    );
                  })}
                </div>
              )}
              {setting.requiredCapability && (
                <div className="space-y-1 px-4">
                  <p className="type-label text-muted-foreground">
                    {t("liveActivityRequiredPermission")}
                  </p>
                  <p className="type-label">{capabilityTitle(setting.requiredCapability, t)}</p>
                </div>
              )}
              <fieldset className="px-4">
                <legend className="type-label mb-3 text-muted-foreground">{t("rolesTitle")}</legend>
                {setting.enabled && setting.roleIds.length === 0 && (
                  <p className="mb-2 text-muted-foreground text-sm">
                    {t("liveActivityNoRolesHint")}
                  </p>
                )}
                <ul className="grid gap-2 sm:grid-cols-2">
                  {roles.map((role) => (
                    <li key={role.id} className="flex items-center gap-2">
                      <Checkbox
                        id={`${id}-role-${role.id}`}
                        checked={selectedRoles.has(role.id)}
                        onCheckedChange={(checked) => toggleRole(role.id, checked === true)}
                      />
                      <Label
                        htmlFor={`${id}-role-${role.id}`}
                        className="min-w-0 truncate font-normal"
                      >
                        {role.name}
                      </Label>
                    </li>
                  ))}
                </ul>
              </fieldset>
              <div className="flex justify-end gap-1 px-4">
                <IconButton
                  variant="ghost"
                  label={t("moveUp")}
                  disabled={index <= 0}
                  onClick={() => onMove(index - 1)}
                >
                  <ArrowUpIcon aria-hidden="true" />
                </IconButton>
                <IconButton
                  variant="ghost"
                  label={t("moveDown")}
                  disabled={index >= count - 1}
                  onClick={() => onMove(index + 1)}
                >
                  <ArrowDownIcon aria-hidden="true" />
                </IconButton>
              </div>
            </div>
          )}
        </li>
      )}
    </SortableItem>
  );
}
