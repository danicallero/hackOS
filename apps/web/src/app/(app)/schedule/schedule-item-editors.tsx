"use client";

import { scheduleItemToTranslations } from "@hackos/shared/schedule-form";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";
import {
  cleanScheduleForm,
  EMPTY_SCHEDULE_FORM,
  pendingOwnerToInput,
  ScheduleFormModal,
  scheduleDuplicateForm,
  scheduleItemToForm,
} from "./schedule-form-modal";

/** H48/H59: the create, edit and duplicate editors of the run-of-show. */
export function ScheduleItemEditors({
  createOpen,
  setCreateOpen,
  editingItem,
  setEditingItem,
  duplicatingItem,
  setDuplicatingItem,
  onSaved,
}: {
  createOpen: boolean;
  setCreateOpen: (open: boolean) => void;
  editingItem: PublicScheduleItem | null;
  setEditingItem: (item: PublicScheduleItem | null) => void;
  duplicatingItem: PublicScheduleItem | null;
  setDuplicatingItem: (item: PublicScheduleItem | null) => void;
  onSaved: () => void;
}) {
  const { t, language } = useLocale();
  return (
    <>
      <ScheduleFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t("newScheduleItem")}
        initial={EMPTY_SCHEDULE_FORM}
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
          toast.success(t("scheduleItemCreated"), { compactTitle: t("toastCreateActivity") });
          setCreateOpen(false);
          onSaved();
          return created;
        }}
      />

      {editingItem && (
        <ScheduleFormModal
          open={Boolean(editingItem)}
          onOpenChange={(open) => {
            if (!open) setEditingItem(null);
          }}
          title={t("editScheduleItem")}
          initial={scheduleItemToForm(editingItem, language)}
          initialTranslations={scheduleItemToTranslations(editingItem, language)}
          initialSpeakers={editingItem.speakers}
          scheduleId={editingItem.id}
          claim={
            editingItem.claimedBy
              ? {
                  name: editingItem.claimedBy.name,
                  onRelease: async () => {
                    try {
                      await sponsorSlotsApi.releaseAsStaff(editingItem.id);
                      setEditingItem(null);
                      onSaved();
                    } catch (err) {
                      toast.error(
                        apiErrorText(err, t, t("couldNotReleaseSlot")),
                        t("toastReleaseSlot"),
                      );
                    }
                  },
                }
              : undefined
          }
          onSubmit={async (values) => {
            const updated = await logisticsApi.updateSchedule(
              editingItem.id,
              cleanScheduleForm(values),
            );
            toast.success(t("scheduleItemUpdated"), { compactTitle: t("toastSaveActivity") });
            setEditingItem(null);
            // A full edit can move the item to a different day/audience, so
            // a full reload (not a local patch) keeps grouping/filtering correct.
            onSaved();
            return updated;
          }}
        />
      )}

      {duplicatingItem && (
        <ScheduleFormModal
          open={Boolean(duplicatingItem)}
          onOpenChange={(open) => {
            if (!open) setDuplicatingItem(null);
          }}
          title={t("duplicateScheduleItem")}
          initial={scheduleDuplicateForm(duplicatingItem, language, t)}
          initialSpeakers={duplicatingItem.speakers}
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
