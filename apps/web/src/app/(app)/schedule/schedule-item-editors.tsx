"use client";

import { scheduleItemToTranslations } from "@hackos/shared/schedule-form";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import {
  cleanScheduleForm,
  pendingOwnerToInput,
  ScheduleFormModal,
  scheduleDuplicateForm,
  scheduleItemToForm,
} from "./schedule-form-modal";
import { offerRetimeUndo, retimed } from "./schedule-retime";

/** H48, H59 */
export function ScheduleItemEditors({
  editingItem,
  setEditingItem,
  duplicatingItem,
  setDuplicatingItem,
  onSaved,
  offerTranslations,
}: {
  editingItem: PublicScheduleItem | null;
  setEditingItem: (item: PublicScheduleItem | null) => void;
  duplicatingItem: PublicScheduleItem | null;
  setDuplicatingItem: (item: PublicScheduleItem | null) => void;
  onSaved: () => void;
  /** H50 */
  offerTranslations?: (item: PublicScheduleItem) => void;
}) {
  const { t, language } = useLocale();
  const { open: editOpen, value: edited, key: editKey } = useOverlayPresence(editingItem);
  const {
    open: duplicateOpen,
    value: duplicated,
    key: duplicateKey,
  } = useOverlayPresence(duplicatingItem);
  return (
    <>
      {edited && (
        <ScheduleFormModal
          key={editKey}
          open={editOpen}
          onOpenChange={(open) => {
            if (!open) setEditingItem(null);
          }}
          title={t("editScheduleItem")}
          initial={scheduleItemToForm(edited, language)}
          initialTranslations={scheduleItemToTranslations(edited, language)}
          initialSpeakers={edited.speakers}
          scheduleId={edited.id}
          claim={edited.claimedBy}
          onAssigned={onSaved}
          onSaved={offerTranslations}
          onSubmit={async (values) => {
            const updated = await logisticsApi.updateSchedule(edited.id, {
              ...cleanScheduleForm(values),
              translations: values.translations,
            });
            if (
              edited.visibility === "shown" &&
              updated.visibility === "shown" &&
              retimed(edited, updated)
            )
              offerRetimeUndo(t, edited, onSaved);
            else toast.success(t("scheduleItemUpdated"), { compactTitle: t("toastSaveActivity") });
            setEditingItem(null);
            // A full edit can change the day or audience, so reload rather than patch locally.
            onSaved();
            return updated;
          }}
        />
      )}

      {duplicated && (
        <ScheduleFormModal
          key={duplicateKey}
          open={duplicateOpen}
          onOpenChange={(open) => {
            if (!open) setDuplicatingItem(null);
          }}
          title={t("duplicateScheduleItem")}
          submitLabel={t("scheduleDuplicateItem")}
          initial={scheduleDuplicateForm(duplicated, language, t)}
          initialSpeakers={duplicated.speakers}
          onSaved={offerTranslations}
          onSubmit={async (values, pendingOwners, rsvp) => {
            const created = await logisticsApi.createSchedule({
              ...cleanScheduleForm(values),
              ...(rsvp ? { rsvp } : {}),
            });
            await Promise.all(
              pendingOwners.map((owner) =>
                logisticsApi.addScheduleOwner(created.id, pendingOwnerToInput(owner)),
              ),
            );
            toast.success(t("scheduleItemDuplicated"), {
              compactTitle: t("toastDuplicateActivity"),
            });
            setDuplicatingItem(null);
            onSaved();
            return created;
          }}
        />
      )}
    </>
  );
}
