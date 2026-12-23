"use client";

import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { resolveLocation, resolveScheduleText } from "@hackos/shared/localized-text";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { MicrophoneStageIcon } from "@phosphor-icons/react/dist/csr/MicrophoneStage";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { BARE_FIELD, ChoiceRow, Row, RowGroup } from "@/components/common/form-rows";
import { GuestSpeakersField } from "@/components/common/guest-speakers-field";
import { Markdown } from "@/components/common/markdown";
import { MarkdownField } from "@/components/common/markdown-field";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import type { SponsorActivity, SponsorActivityInput, SponsorSlot } from "@/lib/sponsor-slots";
import type { SponsorTalk } from "@/lib/sponsor-talks";
import { scheduleDayKey } from "./schedule-model";
import { hourRange } from "./sponsor-hours";

const KINDS = ACTIVITY_KINDS.filter((kind) => !isMealActivityKind(kind));
const NEW_TALK = "new";

/** H68, H69 */
export function SponsorTalkPanel({
  open,
  talk,
  booked,
  hours,
  withoutHour,
  company,
  representatives,
  onTalk,
  onBookOnly,
  onSave,
  onClose,
}: {
  open: boolean;
  talk: SponsorTalk;
  /** Otherwise saving books the hour. */
  booked: boolean;
  hours: SponsorSlot[];
  withoutHour: SponsorActivity[];
  company: string;
  representatives: { userId: number; name: string }[];
  onTalk: (activity: SponsorActivity | null) => void;
  onBookOnly: (slot: SponsorSlot) => Promise<void>;
  onSave: (input: SponsorActivityInput) => Promise<void>;
  onClose: () => void;
}) {
  const { t, language } = useLocale();
  const { activity } = talk;
  const [initial] = useState<SponsorActivityInput>(() => ({
    title: activity?.title ?? "",
    description: activity?.description ?? "",
    type: activity?.type ?? talk.slot?.content?.type ?? "talk",
    guestSpeakers: activity?.guestSpeakers ?? [],
    speakerUserIds: (activity?.speakers ?? []).map((s) => s.userId),
    scheduleId: talk.slot?.id,
  }));
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState<"save" | "book" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const set = (next: Partial<SponsorActivityInput>) => setValues((v) => ({ ...v, ...next }));

  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useUnsavedChangesGuard(dirty);
  const slot = hours.find((hour) => hour.id === values.scheduleId);
  const people = new Map(
    [...(activity?.speakers ?? []), ...representatives].map((p) => [p.userId, p.name]),
  );
  const days = Map.groupBy(hours, (hour) => scheduleDayKey(hour.startsAt));
  const brief = !activity?.scheduleId && slot?.content ? slot.content : null;
  const briefText = brief && resolveScheduleText(brief, language).description;

  const titleMissing = !values.title.trim();

  async function submit(kind: "save" | "book", action: () => Promise<void>) {
    setPending(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(apiErrorText(err, t, t(booked ? "couldNotSaveTalk" : "couldNotBookHour")));
      setPending(null);
    }
  }

  return (
    <SidePanelEditor
      open={open}
      pending={pending !== null}
      dirty={dirty}
      openHeader
      icon={CalendarDotsIcon}
      title={t(
        activity?.scheduleId
          ? "sponsorTalkEditTitle"
          : booked
            ? "sponsorTalkWrite"
            : "sponsorBookTitle",
      )}
      description={company}
      onOpenChange={async (next) => {
        if (!next && (await confirmDiscardUnsavedChanges(dirty))) onClose();
      }}
      footer={
        <>
          {!booked && !activity && slot && (
            <Button
              variant="outline"
              loading={pending === "book"}
              disabled={pending !== null}
              onClick={() => void submit("book", () => onBookOnly(slot))}
            >
              {t("sponsorBookLater")}
            </Button>
          )}
          <SubmitButton
            pending={pending === "save"}
            disabled={pending !== null || hours.length === 0}
            onClick={() => {
              setChecked(titleMissing || !slot);
              if (titleMissing || !slot) {
                document.getElementById(slot ? "talk-title" : "talk-hour")?.focus();
                return;
              }
              void submit("save", () =>
                onSave({
                  ...values,
                  title: values.title.trim(),
                  description: values.description?.trim() || null,
                }),
              );
            }}
          >
            {t(booked ? "save" : "sponsorBook")}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-(--page-section-gap)">
        {error && <ContextualError message={error} />}

        <RowGroup>
          <Row icon={ClockIcon} className="justify-between">
            <Label htmlFor="talk-hour" required className="font-normal">
              {t("sponsorHour")}
            </Label>
            <Select
              value={slot ? String(slot.id) : ""}
              onValueChange={(id) => {
                set({ scheduleId: Number(id) });
                setError(null);
              }}
              disabled={!hours.some((hour) => hour.id !== slot?.id)}
            >
              <SelectTrigger
                id="talk-hour"
                aria-required
                className={BARE_FIELD}
                aria-invalid={checked && !slot}
                aria-describedby={checked && !slot ? "talk-hour-error" : undefined}
              >
                <SelectValue placeholder={t("sponsorChooseHour")}>
                  {slot &&
                    `${formatEventDate(slot.startsAt, language, "weekdayDayMonthText")}, ${hourRange(slot, language)}`}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {[...days].map(([day, dayHours]) => (
                  <SelectGroup key={day}>
                    <SelectLabel>
                      {formatEventDate(
                        (dayHours[0] as SponsorSlot).startsAt,
                        language,
                        "weekdayDayMonthLong",
                      )}
                    </SelectLabel>
                    {dayHours.map((hour) => (
                      <SelectItem key={hour.id} value={String(hour.id)}>
                        {hourRange(hour, language)},{" "}
                        {resolveLocation(hour, language) ?? t("sponsorRoomPending")}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </Row>
          {slot && (
            <Row icon={MapPinIcon}>
              <span className="min-w-0 text-sm wrap-anywhere">
                {resolveLocation(slot, language) ?? t("sponsorRoomPending")}
              </span>
            </Row>
          )}
        </RowGroup>
        {checked && !slot && (
          <FieldError id="talk-hour-error">{t("sponsorHourRequired")}</FieldError>
        )}
        {hours.length === 0 && <EmptyState art="clock" inline title={t("sponsorNoHourLeft")} />}
        {briefText && <Markdown className="px-4 text-sm">{briefText}</Markdown>}

        {withoutHour.length > 0 && (
          <RowGroup>
            <Row icon={MicrophoneStageIcon} className="justify-between">
              <Label htmlFor="talk-choice" className="font-normal">
                {t("sponsorTalkLabel")}
              </Label>
              <Select
                value={activity ? String(activity.id) : NEW_TALK}
                onValueChange={async (id) => {
                  if (!(await confirmDiscardUnsavedChanges(dirty))) return;
                  onTalk(withoutHour.find((option) => String(option.id) === id) ?? null);
                }}
              >
                <SelectTrigger id="talk-choice" className={`${BARE_FIELD} min-w-0`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {withoutHour.map((option) => (
                    <SelectItem key={option.id} value={String(option.id)}>
                      {resolveScheduleText(option, language).title}
                    </SelectItem>
                  ))}
                  <SelectItem value={NEW_TALK}>{t("sponsorTalkNew")}</SelectItem>
                </SelectContent>
              </Select>
            </Row>
          </RowGroup>
        )}

        <div className="space-y-2">
          <Label htmlFor="talk-title" required>
            {t("titleLabel")}
          </Label>
          <Input
            id="talk-title"
            value={values.title}
            maxLength={300}
            required
            aria-invalid={checked && titleMissing}
            aria-describedby={checked && titleMissing ? "talk-title-error" : undefined}
            onChange={(e) => set({ title: e.target.value })}
          />
          {checked && titleMissing && (
            <FieldError id="talk-title-error">{t("sponsorTitleRequired")}</FieldError>
          )}
        </div>
        <MarkdownField
          id="talk-description"
          label={t("descriptionLabel")}
          value={values.description ?? ""}
          onChange={(description) => set({ description })}
        />

        <RowGroup>
          <Row icon={SparkleIcon} className="justify-between">
            <Label htmlFor="talk-type" required className="font-normal">
              {t("colType")}
            </Label>
            <Select value={values.type} onValueChange={(type) => set({ type })}>
              <SelectTrigger id="talk-type" aria-required className={BARE_FIELD}>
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
          </Row>
        </RowGroup>

        {people.size > 0 && (
          <RowGroup title={t("scheduleSpeakersLabel")}>
            <fieldset className="contents">
              <legend className="sr-only">{t("scheduleSpeakersLabel")}</legend>
              {[...people].map(([userId, name]) => (
                <ChoiceRow
                  key={userId}
                  type="checkbox"
                  label={name}
                  checked={values.speakerUserIds.includes(userId)}
                  onChange={(e) =>
                    set({
                      speakerUserIds: e.target.checked
                        ? [...values.speakerUserIds, userId]
                        : values.speakerUserIds.filter((id) => id !== userId),
                    })
                  }
                />
              ))}
            </fieldset>
          </RowGroup>
        )}
        <GuestSpeakersField
          title={t("sponsorOtherSpeakers")}
          value={values.guestSpeakers}
          onChange={(guestSpeakers) => set({ guestSpeakers })}
        />
      </div>
    </SidePanelEditor>
  );
}
