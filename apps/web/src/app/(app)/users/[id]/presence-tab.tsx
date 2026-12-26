"use client";

// H24

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { EmptyState } from "@/components/common/empty-state";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { LoadFailure } from "@/components/common/load-failure";
import { Modal } from "@/components/common/modal";
import { PageSection } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows, SkeletonSection } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { PresenceTimeline } from "@/components/logistics/presence-timeline";
import { errorMessage } from "@/components/logistics/ui";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { LinkButton } from "@/components/ui/link-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { ApiError } from "@/lib/api";
import {
  eventDateFormat,
  formatDurationMinutes,
  fromDatetimeLocal,
  toDatetimeLocal,
} from "@/lib/datetime";
import { API_URL } from "@/lib/env";
import { useLocale } from "@/lib/i18n";
import {
  logisticsApi,
  type PresenceConflict,
  type PresenceTimelineData,
  type PresenceTimelineSignal,
  type TimeLogEntry,
} from "@/lib/logistics";
import { conflictBounds, guaranteedMinutes, provisionalMinutes } from "@/lib/presence-timeline";
import { useCan, useSessionContext } from "@/lib/session";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { formatUserDate } from "./shared";

/**
 * H24: follows the mobile presence model, so edits, conflict repair and freshness share one read
 * model.
 */
export function PresenceSection({ userId }: { userId: number }) {
  const { t } = useLocale();
  const { canAny } = useSessionContext();
  const canRead = canAny(CAPABILITIES.PRESENCE_SCAN, CAPABILITIES.LOGISTICS_STATS);
  const canEdit = useCan(CAPABILITIES.PRESENCE_SCAN);
  const canExport = useCan(CAPABILITIES.LOGISTICS_STATS);
  const [editing, setEditing] = useState<TimeLogEntry | null>(null);
  const [deleting, setDeleting] = useState<TimeLogEntry | null>(null);
  const [addingSignal, setAddingSignal] = useState(false);
  const [editingActivity, setEditingActivity] = useState<PresenceTimelineSignal | null>(null);
  const [deletingActivity, setDeletingActivity] = useState<PresenceTimelineSignal | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState<PresenceConflict | null>(null);
  const added = useOverlayPresence(addingSignal);
  const resolved = useOverlayPresence(resolvingConflict);
  const editedActivity = useOverlayPresence(editingActivity);
  const edited = useOverlayPresence(editing);
  const deleted = useOverlayPresence(deleting);
  const deletedActivity = useOverlayPresence(deletingActivity);

  const {
    data: timeline,
    loading,
    error,
    reload: load,
    refresh,
  } = useServerResource(
    ["users", userId, "presence-timeline"],
    (signal) => logisticsApi.presenceTimeline(userId, signal),
    { enabled: canRead },
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], refresh, {
    enabled: canRead,
  });
  useLiveReload(
    domainScope(SSE_TOPICS.LOGISTICS),
    [EVENTS.LOGISTICS_PRESENCE_SCAN, EVENTS.LOGISTICS_ACTIVITY_SCAN, EVENTS.DOMAIN_CHANGED],
    refresh,
    { enabled: canRead },
  );

  if (!canRead || (error instanceof ApiError && error.status === 403)) {
    return (
      <EmptyState
        art="locked"
        title={t("presenceUnavailableTitle")}
        description={t("presenceUnavailableDesc")}
      />
    );
  }
  if (loading) {
    return (
      <SkeletonRegion>
        <SkeletonSection prominent>
          <SkeletonRows rows={3} compact />
        </SkeletonSection>
      </SkeletonRegion>
    );
  }
  if (error || !timeline) {
    return (
      <LoadFailure title={t("couldNotLoadPresenceTitle")} error={error} onRetry={() => load()} />
    );
  }

  const guaranteed = guaranteedMinutes(timeline.windows);
  const provisional = provisionalMinutes(timeline.windows);

  return (
    <PageSection
      prominent
      title={t("presence")}
      action={
        canEdit || canExport ? (
          <div className="flex flex-wrap gap-2">
            {canExport && (
              <LinkButton
                variant="outline"
                href={`${API_URL}/api/presence/hours/${userId}/export.csv?format=full`}
              >
                <DownloadSimpleIcon className="size-4" aria-hidden="true" />
                {t("exportHoursDetailed")}
              </LinkButton>
            )}
            {canEdit && (
              <Button type="button" variant="outline" onClick={() => setAddingSignal(true)}>
                <PlusIcon className="size-4" aria-hidden="true" />
                {t("addPresenceSignal")}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {timeline.signals.length > 0 && (
          <dl className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <dt className="sr-only">{t("columnHours")}</dt>
            <dd className="type-figure">{formatDurationMinutes(guaranteed + provisional, t)}</dd>
            {provisional > 0 && (
              <dd className="text-muted-foreground text-sm tabular-nums">
                {t("presenceProvisionalTotal", {
                  duration: formatDurationMinutes(provisional, t),
                })}
              </dd>
            )}
          </dl>
        )}
        <PresenceTimeline
          data={timeline}
          canEdit={canEdit}
          onEdit={(signal) => {
            if (signal.source === "door") {
              setEditing({
                id: signal.id,
                kind: signal.kind as "in" | "out",
                scannedAt: signal.occurredAt,
                notes: signal.notes,
                scannedBy: signal.recordedBy,
              });
            } else {
              setEditingActivity(signal);
            }
          }}
          onDelete={(signal) => {
            if (signal.source === "door") {
              setDeleting({
                id: signal.id,
                kind: signal.kind as "in" | "out",
                scannedAt: signal.occurredAt,
                notes: signal.notes,
                scannedBy: signal.recordedBy,
              });
            } else {
              setDeletingActivity(signal);
            }
          }}
          onAddExit={setResolvingConflict}
          onDeleteSecondEntry={(conflict) =>
            setDeleting({
              id: conflict.secondLogId,
              kind: "in",
              scannedAt: conflict.to,
              notes: null,
              scannedBy: null,
            })
          }
        />
        {added.value && (
          <PresenceSignalModal
            key={added.key}
            open={added.open}
            userId={userId}
            activities={timeline.activities}
            onClose={() => setAddingSignal(false)}
            onSaved={() => {
              setAddingSignal(false);
              void load();
            }}
          />
        )}
        {resolved.value && (
          <PresenceSignalModal
            key={resolved.key}
            open={resolved.open}
            userId={userId}
            activities={timeline.activities}
            conflict={resolved.value}
            onClose={() => setResolvingConflict(null)}
            onSaved={() => {
              setResolvingConflict(null);
              void load();
            }}
          />
        )}
        {editedActivity.value && (
          <PresenceSignalModal
            key={editedActivity.key}
            open={editedActivity.open}
            userId={userId}
            activities={timeline.activities}
            signal={editedActivity.value}
            onClose={() => setEditingActivity(null)}
            onSaved={() => {
              setEditingActivity(null);
              void load();
            }}
          />
        )}
        {edited.value && (
          <EditTimeLogModal
            key={edited.key}
            open={edited.open}
            log={edited.value}
            onClose={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              void load();
            }}
          />
        )}
        {deleted.value && (
          <DeleteTimeLogModal
            key={deleted.key}
            open={deleted.open}
            log={deleted.value}
            onClose={() => setDeleting(null)}
            onDeleted={() => {
              setDeleting(null);
              void load();
            }}
          />
        )}
        {deletedActivity.value && (
          <DeletePresenceActivityModal
            key={deletedActivity.key}
            open={deletedActivity.open}
            signal={deletedActivity.value}
            onClose={() => setDeletingActivity(null)}
            onDeleted={() => {
              setDeletingActivity(null);
              void load();
            }}
          />
        )}
      </div>
    </PageSection>
  );
}

function EditTimeLogModal({
  open,
  log,
  onClose,
  onSaved,
}: {
  open: boolean;
  log: TimeLogEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [kind, setKind] = useState<"in" | "out">(log.kind);
  const [scannedAt, setScannedAt] = useState(toDatetimeLocal(log.scannedAt));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setPending(true);
    setError("");
    try {
      await logisticsApi.updateTimeLog(log.id, {
        kind,
        scannedAt: fromDatetimeLocal(scannedAt) as string,
      });
      toast.success(t("scanUpdated"), { compactTitle: t("toastEditScan") });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, t, t("couldNotUpdateScan")));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      pending={pending}
      onOpenChange={(open) => !open && onClose()}
      title={t("editDoorScan")}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {t("cancel")}
          </Button>
          <SubmitButton pending={pending} onClick={save}>
            {t("saveChanges")}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="edit-presence-kind" required>
            {t("directionLabel")}
          </Label>
          <Select value={kind} onValueChange={(v) => setKind(v as "in" | "out")}>
            <SelectTrigger id="edit-presence-kind" aria-required className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="in">{t("entryOption")}</SelectItem>
              <SelectItem value="out">{t("exitOption")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-presence-time" required>
            {t("timeLabel")}
          </Label>
          <DateTimeInput
            id="edit-presence-time"
            aria-required
            value={scannedAt}
            onChange={setScannedAt}
          />
        </div>
        {error && <ContextualError message={error} />}
      </div>
    </Modal>
  );
}

function DeleteTimeLogModal({
  open,
  log,
  onClose,
  onDeleted,
}: {
  open: boolean;
  log: TimeLogEntry;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { language, t } = useLocale();
  const [pending, setPending] = useState(false);

  async function remove() {
    setPending(true);
    try {
      await logisticsApi.deleteTimeLog(log.id);
      toast.success(t("scanDeleted"), { compactTitle: t("toastDeleteScan") });
      onDeleted();
    } catch (err) {
      toast.error(errorMessage(err, t, t("couldNotDeleteScan")), t("toastDeleteScan"));
      setPending(false);
    }
  }

  return (
    <AlertModal
      open={open}
      onOpenChange={(open) => !open && onClose()}
      title={t("deleteThisScan")}
      description={t("removesEntryExitScan", {
        direction: log.kind === "in" ? t("entryLower") : t("exitLower"),
        time: formatUserDate(log.scannedAt, language),
      })}
      cancelLabel={t("cancel")}
      confirmLabel={t("deleteAction")}
      pending={pending}
      destructive
      onConfirm={() => void remove()}
    />
  );
}

function PresenceSignalModal({
  open,
  userId,
  activities,
  signal,
  conflict,
  onClose,
  onSaved,
}: {
  open: boolean;
  userId: number;
  activities: PresenceTimelineData["activities"];
  signal?: PresenceTimelineSignal;
  conflict?: PresenceConflict;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { language, t } = useLocale();
  const editingActivity = signal?.source === "activity";
  const resolvingConflict = Boolean(conflict);
  const bounds = conflict ? conflictBounds(conflict) : null;
  const conflictDateTime = eventDateFormat(language, "dayMonthTime");
  const [kind, setKind] = useState<"in" | "out" | "activity">(
    resolvingConflict ? "out" : editingActivity ? "activity" : "in",
  );
  const [activityId, setActivityId] = useState(
    signal?.activityId ? String(signal.activityId) : activities[0] ? String(activities[0].id) : "",
  );
  const [occurredAt, setOccurredAt] = useState(
    conflict ? "" : toDatetimeLocal(signal?.occurredAt ?? new Date().toISOString()),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const timeMissing = submitted && !occurredAt;
  const activityMissing = submitted && kind === "activity" && !activityId;

  async function save() {
    setSubmitted(true);
    if (!occurredAt || (kind === "activity" && !activityId)) return;
    const occurredAtDate = new Date(fromDatetimeLocal(occurredAt) ?? Number.NaN);
    if (
      bounds &&
      (Number.isNaN(occurredAtDate.getTime()) ||
        occurredAtDate <= bounds.min ||
        occurredAtDate >= bounds.max)
    ) {
      setError(t("presenceConflictTimeInvalid"));
      return;
    }
    setPending(true);
    setError("");
    try {
      if (editingActivity && signal) {
        await logisticsApi.updatePresenceActivity(signal.id, {
          activityId: Number(activityId),
          occurredAt: fromDatetimeLocal(occurredAt) as string,
        });
      } else if (kind === "activity") {
        await logisticsApi.createPresenceSignal(userId, {
          kind,
          activityId: Number(activityId),
          occurredAt: fromDatetimeLocal(occurredAt) as string,
        });
      } else {
        await logisticsApi.createPresenceSignal(userId, {
          kind,
          occurredAt: fromDatetimeLocal(occurredAt) as string,
        });
      }
      toast.success(editingActivity ? t("presenceSignalUpdated") : t("presenceSignalAdded"), {
        compactTitle: t("toastPresenceActivity"),
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, t, t("couldNotSavePresenceSignal")));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      pending={pending}
      onOpenChange={(open) => !open && onClose()}
      title={
        resolvingConflict
          ? t("presenceResolveConflict")
          : editingActivity
            ? t("editPresenceActivity")
            : t("addPresenceSignal")
      }
      description={
        conflict
          ? t("presenceConflictBounds", {
              from: conflictDateTime.format(new Date(conflict.from)),
              to: conflictDateTime.format(new Date(conflict.to)),
            })
          : undefined
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {t("cancel")}
          </Button>
          <SubmitButton pending={pending} onClick={save}>
            {t(
              resolvingConflict
                ? "presenceResolveConflict"
                : editingActivity
                  ? "saveChanges"
                  : "addPresenceSignal",
            )}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-4">
        {!editingActivity && (
          <div className="space-y-2">
            <Label htmlFor="presence-signal-kind" required>
              {t("signalType")}
            </Label>
            <Select value={kind} onValueChange={(value) => setKind(value as typeof kind)}>
              <SelectTrigger id="presence-signal-kind" aria-required className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {!resolvingConflict && <SelectItem value="in">{t("entryOption")}</SelectItem>}
                <SelectItem value="activity">{t("activityOrMeal")}</SelectItem>
                <SelectItem value="out">{t("exitOption")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        {kind === "activity" && (
          <div className="space-y-2">
            <Label htmlFor="presence-activity" required>
              {t("columnActivity")}
            </Label>
            <EntityCombobox
              id="presence-activity"
              aria-required
              options={activities}
              value={activityId}
              onChange={setActivityId}
              getId={(activity) => activity.id}
              getLabel={(activity) => activity.name}
              placeholder={t("chooseActivityOption")}
              aria-invalid={activityMissing || undefined}
              aria-describedby={activityMissing ? "presence-activity-error" : undefined}
            />
            {activityMissing && (
              <FieldError id="presence-activity-error">{t("fieldRequired")}</FieldError>
            )}
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="presence-signal-time" required>
            {t("timeLabel")}
          </Label>
          <DateTimeInput
            id="presence-signal-time"
            aria-required
            value={occurredAt}
            min={bounds ? toDatetimeLocal(bounds.min.toISOString(), true) : undefined}
            max={toDatetimeLocal((bounds?.max ?? new Date()).toISOString(), Boolean(bounds))}
            step={bounds ? 1 : undefined}
            onChange={setOccurredAt}
            aria-invalid={timeMissing || undefined}
            aria-describedby={timeMissing ? "presence-signal-time-error" : undefined}
          />
          {timeMissing && (
            <FieldError id="presence-signal-time-error">{t("fieldRequired")}</FieldError>
          )}
        </div>
        {error && <ContextualError message={error} />}
      </div>
    </Modal>
  );
}

function DeletePresenceActivityModal({
  open,
  signal,
  onClose,
  onDeleted,
}: {
  open: boolean;
  signal: PresenceTimelineSignal;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { language, t } = useLocale();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setPending(true);
    setError("");
    try {
      await logisticsApi.deletePresenceActivity(signal.id);
      toast.success(t("presenceSignalDeleted"), { compactTitle: t("toastRemovePresence") });
      onDeleted();
    } catch (err) {
      setError(errorMessage(err, t, t("couldNotDeletePresenceSignal")));
      setPending(false);
    }
  }

  return (
    <AlertModal
      open={open}
      onOpenChange={(open) => !open && onClose()}
      title={t("deletePresenceSignal")}
      description={t("deletePresenceActivityDesc", {
        activity: signal.activityName ?? t("activityOrMeal"),
        time: formatUserDate(signal.occurredAt, language),
      })}
      cancelLabel={t("cancel")}
      confirmLabel={t("deleteAction")}
      pending={pending}
      destructive
      onConfirm={() => void remove()}
    >
      {error && <ContextualError message={error} />}
    </AlertModal>
  );
}
