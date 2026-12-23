"use client";

// H29, H46.

import { resolveRoom } from "@hackos/shared/localized-text";
import { placeToForm } from "@hackos/shared/schedule-form";
import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { useEffect, useState } from "react";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { LoadFailure } from "@/components/common/load-failure";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { AssignmentsEditor } from "@/components/queue/room-panels";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Label } from "@/components/ui/label";
import { apiErrorText } from "@/lib/api-error-text";
import { hasI18nText } from "@/lib/application-field-serialize";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import type { Room, RoomAssignments } from "@/lib/queue";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary, I18nText } from "@/lib/types";

export type RoomFormValues = {
  name: I18nText;
  location: I18nText;
  enterpriseId: string;
};

const EMPTY_FORM: RoomFormValues = {
  name: EMPTY_I18N,
  location: EMPTY_I18N,
  enterpriseId: "",
};

export function RoomFormPanel({
  open,
  mode,
  room,
  assignments,
  enterprises,
  detailsError,
  onRetryDetails,
  onOpenChange,
  onCloseAutoFocus,
  onSubmit,
  onSetEnterprise,
  onClearEnterprise,
}: {
  open: boolean;
  mode: "create" | "edit";
  room: Room | null;
  assignments: RoomAssignments | null;
  enterprises: EnterpriseSummary[];
  detailsError: string | null;
  onRetryDetails: () => Promise<unknown>;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: React.ComponentProps<typeof SidePanelEditor>["onCloseAutoFocus"];
  onSubmit: (values: RoomFormValues) => Promise<void>;
  onSetEnterprise: (enterpriseId: number) => Promise<void>;
  onClearEnterprise: () => Promise<void>;
}) {
  const { t, language } = useLocale();
  const [values, setValues] = useState<RoomFormValues>(EMPTY_FORM);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState(false);

  useEffect(() => {
    setValues(
      mode === "edit" && room
        ? {
            name: placeToForm(room.name, room.name_i18n, language),
            location: placeToForm(room.location, room.location_i18n, language),
            enterpriseId: "",
          }
        : EMPTY_FORM,
    );
    setNameError(false);
  }, [mode, room, language]);

  async function submit() {
    if (pending) return;
    if (!hasI18nText(values.name)) {
      setNameError(true);
      focusFirstInvalid(document.getElementById("room-form"));
      return;
    }
    setNameError(false);
    setPending(true);
    try {
      await onSubmit(values);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveRoom")), t("saveRoom"));
    } finally {
      setPending(false);
    }
  }

  const title =
    mode === "create"
      ? t("createRoom")
      : room
        ? resolveRoom(room, language).name
        : t("roomFallback");

  return (
    <SidePanelEditor
      open={open}
      pending={pending}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      title={title}
      icon={BuildingsIcon}
      footer={
        <>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
          <SubmitButton form="room-form" type="submit" pending={pending}>
            {mode === "create" ? t("createRoom") : t("saveRoom")}
          </SubmitButton>
        </>
      }
    >
      <form
        id="room-form"
        noValidate
        className="space-y-(--page-section-gap)"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {mode === "edit" && room && (
          <div className="flex items-center gap-3 rounded-control bg-muted/40 px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t("statusColumn")}</span>
            <StatusBadge tone={room.status === "active" ? "success" : "warning"}>
              {room.status === "active" ? t("roomStatusActive") : t("roomStatusPaused")}
            </StatusBadge>
          </div>
        )}
        <div className="space-y-2">
          <MultilingualInput
            key={`name-${room?.id}`}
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
          key={`location-${room?.id}`}
          label={t("locationLabel")}
          id="room-form-location"
          maxLength={300}
          disabled={pending}
          value={values.location}
          onChange={(location) => setValues((current) => ({ ...current, location }))}
        />

        {mode === "create" && (
          <div className="space-y-2">
            <Label id="room-form-enterprise-label">{t("roomEnterpriseLabel")}</Label>
            <EntityCombobox
              id="room-form-enterprise"
              options={enterprises}
              value={values.enterpriseId}
              onChange={(enterpriseId) => setValues((current) => ({ ...current, enterpriseId }))}
              getId={(enterprise) => enterprise.id}
              getLabel={(enterprise) => enterprise.name}
              placeholder={t("selectRoomEnterprisePlaceholder")}
              searchPlaceholder={t("searchEnterprisesPlaceholder")}
              emptyText={t("noMatchingResultsPeriod")}
              aria-labelledby="room-form-enterprise-label"
              disabled={pending || enterprises.length === 0}
            />
          </div>
        )}

        {mode === "edit" && room && (
          <div className="border-t pt-5">
            {detailsError ? (
              <LoadFailure
                title={t("couldNotLoadQueueSetup")}
                error={detailsError}
                onRetry={onRetryDetails}
              />
            ) : assignments ? (
              <AssignmentsEditor
                roomId={room.id}
                assignments={assignments}
                enterprises={enterprises}
                onSetEnterprise={onSetEnterprise}
                onClearEnterprise={onClearEnterprise}
              />
            ) : (
              <SkeletonRegion>
                <SkeletonForm fields={1} />
              </SkeletonRegion>
            )}
          </div>
        )}
      </form>
    </SidePanelEditor>
  );
}
