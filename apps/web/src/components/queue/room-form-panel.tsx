"use client";

// Focused room editor (H29, H46). The list owns quick edits; this panel owns
// creation and detailed assignment controls.

import { BuildingsIcon } from "@phosphor-icons/react/dist/csr/Buildings";
import { useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { FieldError } from "@/components/common/form-rows";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { AssignmentsEditor } from "@/components/queue/room-panels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { Room, RoomAssignments } from "@/lib/queue";
import { toast } from "@/lib/toast";
import type { EnterpriseSummary } from "@/lib/types";

export type RoomFormValues = {
  name: string;
  location: string;
  enterpriseId: string;
};

const EMPTY_FORM: RoomFormValues = { name: "", location: "", enterpriseId: "" };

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
  onRetryDetails: () => void;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: React.ComponentProps<typeof SidePanelEditor>["onCloseAutoFocus"];
  onSubmit: (values: RoomFormValues) => Promise<void>;
  onSetEnterprise: (enterpriseId: number) => Promise<void>;
  onClearEnterprise: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [values, setValues] = useState<RoomFormValues>(EMPTY_FORM);
  const [pending, setPending] = useState(false);
  const [nameError, setNameError] = useState(false);
  const roomId = room?.id;
  const roomName = room?.name ?? "";
  const roomLocation = room?.location ?? "";

  useEffect(() => {
    setValues(
      mode === "edit" && roomId
        ? { name: roomName, location: roomLocation, enterpriseId: "" }
        : EMPTY_FORM,
    );
    setNameError(false);
  }, [mode, roomId, roomName, roomLocation]);

  async function submit() {
    if (pending) return;
    const name = values.name.trim();
    if (!name) {
      setNameError(true);
      return;
    }
    setNameError(false);
    setPending(true);
    try {
      await onSubmit({ ...values, name, location: values.location.trim() });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveRoom")), t("saveRoom"));
    } finally {
      setPending(false);
    }
  }

  const title = mode === "create" ? t("createRoom") : (room?.name ?? t("roomFallback"));

  return (
    <SidePanelEditor
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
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
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {mode === "edit" && room && (
          <div className="flex items-center justify-between gap-3 rounded-control bg-muted/40 px-3 py-2 text-sm">
            <span className="text-muted-foreground">{t("statusColumn")}</span>
            <StatusBadge tone={room.status === "active" ? "success" : "warning"}>
              {room.status === "active" ? t("roomStatusActive") : t("roomStatusPaused")}
            </StatusBadge>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="room-form-name">{t("name")}</Label>
          <Input
            id="room-form-name"
            autoFocus
            required
            disabled={pending}
            value={values.name}
            aria-invalid={nameError || undefined}
            aria-describedby={nameError ? "room-form-name-error" : undefined}
            onChange={(event) => {
              setValues((current) => ({ ...current, name: event.target.value }));
              if (event.target.value.trim()) setNameError(false);
            }}
          />
          {nameError && (
            <FieldError id="room-form-name-error" className="pb-0">
              {t("roomNameRequired")}
            </FieldError>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="room-form-location">{t("locationLabel")}</Label>
          <Input
            id="room-form-location"
            disabled={pending}
            value={values.location}
            onChange={(event) =>
              setValues((current) => ({ ...current, location: event.target.value }))
            }
          />
        </div>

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
              <ContextualError message={detailsError} onRetry={onRetryDetails} />
            ) : assignments ? (
              <AssignmentsEditor
                roomId={room.id}
                assignments={assignments}
                enterprises={enterprises}
                onSetEnterprise={onSetEnterprise}
                onClearEnterprise={onClearEnterprise}
              />
            ) : (
              <div aria-busy="true" className="space-y-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-9 w-full" />
              </div>
            )}
          </div>
        )}
      </form>
    </SidePanelEditor>
  );
}
