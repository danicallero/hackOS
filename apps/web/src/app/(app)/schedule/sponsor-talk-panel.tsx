"use client";

import { ACTIVITY_KINDS, isMealActivityKind } from "@hackos/shared/activity-kinds";
import { scheduleTypeLabel } from "@hackos/shared/display-labels";
import { resolveLocation, resolveScheduleText } from "@hackos/shared/localized-text";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/csr/CalendarDots";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { MapPinIcon } from "@phosphor-icons/react/dist/csr/MapPin";
import { MicrophoneStageIcon } from "@phosphor-icons/react/dist/csr/MicrophoneStage";
import { SparkleIcon } from "@phosphor-icons/react/dist/csr/Sparkle";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { ChoiceRow, Row, RowGroup } from "@/components/common/form-rows";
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
import type {
  SponsorActivity,
  SponsorActivityInput,
  SponsorSlot,
  TalkCompany,
} from "@/lib/sponsor-slots";
import type { SponsorTalk } from "@/lib/sponsor-talks";
import type { Language } from "@/lib/types";
import { scheduleDayKey } from "./schedule-model";
import { hourRange } from "./sponsor-hours";

const KINDS = ACTIVITY_KINDS.filter((kind) => !isMealActivityKind(kind));
const NEW_TALK = "new";
const NO_HOUR = "none";

/** H68, H69 */
export function SponsorTalkPanel({
  open,
  talk,
  forHour,
  booked,
  hours,
  drafts,
  canAdd,
  company,
  companies,
  onCompany,
  onTalk,
  onBookOnly,
  onSave,
  onClose,
}: {
  open: boolean;
  talk: SponsorTalk;
  /** Opened from an hour, to put a talk in it. */
  forHour: boolean;
  /** The company holds the hour; otherwise choosing one books it. */
  booked: boolean;
  hours: SponsorSlot[];
  /** The company's talks without an hour. */
  drafts: SponsorActivity[];
  /** The company may have one more talk. */
  canAdd: boolean;
  company: TalkCompany | null;
  /** Offered while the talk has no company yet. */
  companies: TalkCompany[];
  onCompany: (id: number) => void;
  onTalk: (activity: SponsorActivity | null) => void;
  onBookOnly: (slot: SponsorSlot) => Promise<void>;
  onSave: (input: SponsorActivityInput, language: Language) => Promise<void>;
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
  // H50: a later change of the screen's language does not change what was typed.
  const [writing] = useState(language);
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState<"save" | "book" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const choosesCompany = companies.length > 0;
  const set = (next: Partial<SponsorActivityInput>) => setValues((v) => ({ ...v, ...next }));

  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useUnsavedChangesGuard(dirty);
  const slot = hours.find((hour) => hour.id === values.scheduleId);
  const people = new Map(
    [...(activity?.speakers ?? []), ...(company?.representatives ?? [])].map((p) => [
      p.userId,
      p.name,
    ]),
  );
  const days = Map.groupBy(hours, (hour) => scheduleDayKey(hour.startsAt));
  const brief = !activity?.scheduleId && slot?.content ? slot.content : null;
  const briefText = brief && resolveScheduleText(brief, language).description;

  const titleMissing = !values.title.trim();
  const books = !booked && Boolean(slot);

  async function submit(kind: "save" | "book", action: () => Promise<void>) {
    setPending(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(apiErrorText(err, t, t(books ? "couldNotBookHour" : "couldNotSaveTalk")));
      setPending(null);
    }
  }

  return (
    <SidePanelEditor
      open={open}
      pending={pending !== null}
      dirty={dirty}
      icon={CalendarDotsIcon}
      title={t(
        forHour
          ? booked
            ? "sponsorTalkWrite"
            : "sponsorBookTitle"
          : activity
            ? "sponsorTalkEditTitle"
            : "sponsorTalkNew",
      )}
      description={choosesCompany ? undefined : company?.name}
      onOpenChange={async (next) => {
        if (!next && (await confirmDiscardUnsavedChanges(dirty))) onClose();
      }}
      footer={
        <>
          {forHour && !booked && !activity && slot && (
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
            disabled={pending !== null}
            onClick={() => {
              setChecked(titleMissing || !company);
              if (titleMissing || !company) {
                document.getElementById(company ? "talk-title" : "talk-company")?.focus();
                return;
              }
              void submit("save", () =>
                onSave(
                  {
                    ...values,
                    title: values.title.trim(),
                    description: values.description?.trim() || null,
                    scheduleId: slot?.id,
                  },
                  writing,
                ),
              );
            }}
          >
            {t(books ? "sponsorBook" : activity || booked ? "saveChanges" : "saveDraft")}
          </SubmitButton>
        </>
      }
    >
      <div className="space-y-(--space-within-section)">
        {error && <ContextualError message={error} />}

        {choosesCompany && (
          <div className="space-y-2">
            <RowGroup>
              <Row icon={BuildingsIcon} className="justify-between">
                <Label htmlFor="talk-company" required className="shrink-0 font-normal">
                  {t("slotCompanyLabel")}
                </Label>
                <Select
                  bare
                  value={company ? String(company.id) : ""}
                  onValueChange={(id) => {
                    set({ speakerUserIds: [] });
                    onCompany(Number(id));
                  }}
                >
                  <SelectTrigger
                    id="talk-company"
                    aria-required
                    aria-invalid={checked && !company}
                    aria-describedby={checked && !company ? "talk-company-error" : undefined}
                  >
                    <SelectValue placeholder={t("selectEnterprisePlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {companies.map((option) => (
                      <SelectItem key={option.id} value={String(option.id)}>
                        {option.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Row>
            </RowGroup>
            {checked && !company && (
              <FieldError id="talk-company-error">{t("companyRequired")}</FieldError>
            )}
          </div>
        )}

        {forHour && drafts.length > 0 && (
          <RowGroup>
            <Row icon={MicrophoneStageIcon} className="justify-between">
              <Label htmlFor="talk-choice" className="font-normal">
                {t("sponsorTalkLabel")}
              </Label>
              <Select
                bare
                value={activity ? String(activity.id) : NEW_TALK}
                onValueChange={async (id) => {
                  if (!(await confirmDiscardUnsavedChanges(dirty))) return;
                  onTalk(drafts.find((option) => String(option.id) === id) ?? null);
                }}
              >
                <SelectTrigger id="talk-choice">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {drafts.map((option) => (
                    <SelectItem key={option.id} value={String(option.id)}>
                      {resolveScheduleText(option, language).title}
                    </SelectItem>
                  ))}
                  {canAdd && <SelectItem value={NEW_TALK}>{t("sponsorTalkNew")}</SelectItem>}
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
            <Select bare value={values.type} onValueChange={(type) => set({ type })}>
              <SelectTrigger id="talk-type" aria-required>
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
          <Row icon={ClockIcon} className="justify-between">
            <Label htmlFor="talk-hour" className="shrink-0 font-normal">
              {t("sponsorHour")}
            </Label>
            <Select
              bare
              value={slot ? String(slot.id) : NO_HOUR}
              onValueChange={(id) => {
                set({ scheduleId: id === NO_HOUR ? undefined : Number(id) });
                setError(null);
              }}
              disabled={!hours.some((hour) => hour.id !== slot?.id)}
            >
              <SelectTrigger id="talk-hour">
                <SelectValue>
                  {slot
                    ? `${formatEventDate(slot.startsAt, language, "weekdayDayMonthText")}, ${hourRange(slot, language)}`
                    : t("sponsorNoHour")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {!booked && <SelectItem value={NO_HOUR}>{t("sponsorNoHour")}</SelectItem>}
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
        {company && hours.length === 0 && (
          <p className="px-4 text-muted-foreground text-sm">
            {t(company.claimsLeft === 0 ? "sponsorNoClaimsLeft" : "sponsorNoHourLeft")}
          </p>
        )}
        {briefText && <Markdown className="px-4 text-sm">{briefText}</Markdown>}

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
