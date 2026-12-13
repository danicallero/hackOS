"use client";

import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { useState } from "react";
import { GuestSpeakersField } from "@/components/common/guest-speakers-field";
import { MultiSelect } from "@/components/common/multi-select";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { SponsorActivity, SponsorActivityInput } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";

const KINDS = ACTIVITY_KINDS.filter((kind) => !isMealActivityKind(kind));

/** H69: the content a company writes; time and place belong to the slot. */
export function SponsorActivityEditor({
  activity,
  defaultType,
  representatives,
  onClose,
  onSave,
}: {
  activity: SponsorActivity | null;
  /** The category of the slot a new activity is written for. */
  defaultType: string | null;
  representatives: { userId: number; name: string }[];
  onClose: () => void;
  onSave: (input: SponsorActivityInput) => Promise<void>;
}) {
  const { t } = useLocale();
  const [values, setValues] = useState<SponsorActivityInput>(() => ({
    title: activity?.title ?? "",
    description: activity?.description ?? "",
    type: activity?.type ?? defaultType ?? "talk",
    guestSpeakers: activity?.guestSpeakers ?? [],
    speakerUserIds: (activity?.speakers ?? []).map((s) => s.userId),
  }));
  const [saving, setSaving] = useState(false);
  const people = new Map(
    [...(activity?.speakers ?? []), ...representatives].map((p) => [p.userId, p.name]),
  );

  async function submit() {
    setSaving(true);
    try {
      await onSave({
        ...values,
        title: values.title.trim(),
        description: values.description?.trim() || null,
      });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveScheduleItem")), t("toastSaveActivity"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SidePanelEditor
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={activity ? t("editScheduleItem") : t("sponsorNewActivity")}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {t("cancel")}
          </Button>
          <SubmitButton pending={saving} disabled={!values.title.trim()} onClick={submit}>
            {t("save")}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="activity-title">{t("titleLabel")}</Label>
          <Input
            id="activity-title"
            value={values.title}
            maxLength={200}
            onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="activity-type">{t("colType")}</Label>
          <Select value={values.type} onValueChange={(type) => setValues((v) => ({ ...v, type }))}>
            <SelectTrigger id="activity-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {scheduleTypeLabel(kind, t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="activity-description">{t("descriptionLabel")}</Label>
          <Textarea
            id="activity-description"
            value={values.description ?? ""}
            onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
          />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium" id="activity-speakers-label">
            {t("scheduleSpeakersLabel")}
          </p>
          <MultiSelect
            id="activity-speakers"
            inDialog
            aria-labelledby="activity-speakers-label"
            options={[...people].map(([userId, name]) => ({ value: String(userId), label: name }))}
            value={values.speakerUserIds.map(String)}
            onChange={(next) => setValues((v) => ({ ...v, speakerUserIds: next.map(Number) }))}
          />
        </div>
        <GuestSpeakersField
          value={values.guestSpeakers}
          onChange={(guestSpeakers) => setValues((v) => ({ ...v, guestSpeakers }))}
        />
      </div>
    </SidePanelEditor>
  );
}
