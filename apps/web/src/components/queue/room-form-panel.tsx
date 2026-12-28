"use client";

// H29, H46.

import { resolveRoom } from "@hackos/shared/localized-text";
import { placeToForm } from "@hackos/shared/schedule-form";
import { DoorIcon } from "@phosphor-icons/react/dist/csr/Door";
import { useState } from "react";
import { AuditHistory } from "@/components/audit/audit-history";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { RoomStatus } from "@/components/queue/room-status";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { apiErrorText } from "@/lib/api-error-text";
import { hasI18nText } from "@/lib/application-field-serialize";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import type { Room } from "@/lib/queue";
import type { EnterpriseSummary, I18nText } from "@/lib/types";

export type RoomFormValues = {
  name: I18nText;
  location: I18nText;
  /** "" for no company. */
  enterpriseId: string;
};

export function RoomFormPanel({
  open,
  room,
  enterprises,
  onOpenChange,
  onCloseAutoFocus,
  onSubmit,
}: {
  open: boolean;
  /** `null` creates one. */
  room: Room | null;
  enterprises: EnterpriseSummary[];
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: React.ComponentProps<typeof SidePanelEditor>["onCloseAutoFocus"];
  onSubmit: (values: RoomFormValues) => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [initial] = useState<RoomFormValues>(() => ({
    name: room ? placeToForm(room.name, room.name_i18n, language) : EMPTY_I18N,
    location: room ? placeToForm(room.location, room.location_i18n, language) : EMPTY_I18N,
    enterpriseId: room?.enterprise_id ? String(room.enterprise_id) : "",
  }));
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useUnsavedChangesGuard(open && dirty);

  const companyChanged = values.enterpriseId !== initial.enterpriseId;
  const serving = room?.queue_name;
  const queueHint =
    companyChanged || !initial.enterpriseId
      ? null
      : serving
        ? t("roomServingQueue", { queue: serving })
        : t("manageFromQueuePage");

  async function submit() {
    if (pending) return;
    if (!hasI18nText(values.name)) {
      setNameError(true);
      focusFirstInvalid(document.getElementById("room-form"));
      return;
    }
    setPending(true);
    setSaveError(null);
    try {
      await onSubmit(values);
    } catch (err) {
      setSaveError(err);
    } finally {
      setPending(false);
    }
  }

  return (
    <SidePanelEditor
      open={open}
      pending={pending}
      dirty={dirty}
      fitContent
      onOpenChange={async (next) => {
        if (next || (await confirmDiscardUnsavedChanges(dirty))) onOpenChange(next);
      }}
      onCloseAutoFocus={onCloseAutoFocus}
      title={room ? resolveRoom(room, language).name : t("createRoom")}
      icon={DoorIcon}
      state={room && room.status !== "active" ? <RoomStatus status={room.status} /> : undefined}
      footerNote={
        companyChanged && serving ? (
          <p role="status">{t("roomStopsServingQueue", { queue: serving })}</p>
        ) : undefined
      }
      footer={
        <SubmitButton form="room-form" type="submit" pending={pending}>
          {room ? t("saveRoom") : t("createRoom")}
        </SubmitButton>
      }
    >
      <form
        id="room-form"
        noValidate
        className="space-y-(--space-within-section)"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {saveError !== null && (
          <ContextualError message={apiErrorText(saveError, t, t("couldNotSaveRoom"))} />
        )}
        <div className="space-y-2">
          <MultilingualInput
            label={t("name")}
            id="room-form-name"
            autoFocus
            required
            maxLength={300}
            disabled={pending}
            value={values.name}
            errorId={nameError ? "room-form-name-error" : undefined}
            onChange={(name) => {
              setValues((current) => ({ ...current, name }));
              if (hasI18nText(name)) setNameError(false);
            }}
          />
          {nameError && <FieldError id="room-form-name-error">{t("roomNameRequired")}</FieldError>}
        </div>

        <MultilingualInput
          label={t("locationLabel")}
          id="room-form-location"
          maxLength={300}
          disabled={pending}
          value={values.location}
          onChange={(location) => setValues((current) => ({ ...current, location }))}
        />

        <div className="space-y-2">
          <Label id="room-form-enterprise-label" htmlFor="room-form-enterprise">
            {t("roomEnterpriseLabel")}
          </Label>
          <EntityCombobox
            id="room-form-enterprise"
            options={enterprises}
            value={values.enterpriseId}
            onChange={(enterpriseId) => setValues((current) => ({ ...current, enterpriseId }))}
            getId={(enterprise) => enterprise.id}
            getLabel={(enterprise) => enterprise.name}
            noneLabel={t("noEnterpriseAssigned")}
            searchPlaceholder={t("searchEnterprisesPlaceholder")}
            aria-labelledby="room-form-enterprise-label"
            aria-describedby={queueHint ? "room-form-enterprise-hint" : undefined}
            disabled={pending}
          />
          {queueHint && <Hint id="room-form-enterprise-hint">{queueHint}</Hint>}
        </div>
      </form>
      {room && <AuditHistory kind="room" id={room.id} className="pt-(--space-within-section)" />}
    </SidePanelEditor>
  );
}
