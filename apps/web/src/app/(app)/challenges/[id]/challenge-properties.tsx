"use client";

import type { I18nText } from "@hackos/shared/questions";
import Link from "next/link";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { MultilingualInput } from "@/components/common/multilingual-input";
import {
  DialogProperty,
  NumberProperty,
  Property,
  PropertyList,
} from "@/components/common/property-list";
import { PublicationProperties } from "@/components/common/publication-properties";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SubmitButton } from "@/components/common/submit-button";
import { ChallengeTimes, useConfiguredTimes } from "@/components/queue/queue-times";
import { FieldError } from "@/components/ui/field-error";
import { useSavedToast } from "@/hooks/use-saved-toast";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { hasI18nText } from "@/lib/application-field-serialize";
import { asI18n, type Challenge, textForDisplay, trimmedI18n } from "@/lib/challenges";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

type Patch = (body: Record<string, unknown>) => Promise<Challenge>;

/** H39, H44, H45 */
export function ChallengeProperties({
  challenge,
  canAdmin,
  canEditTiming,
  canOpenQueue,
  onSaved,
}: {
  challenge: Challenge;
  canAdmin: boolean;
  canEditTiming: boolean;
  canOpenQueue: boolean;
  onSaved: () => void | Promise<void>;
}) {
  const { t, language } = useLocale();
  const configured = useConfiguredTimes();
  const patch: Patch = async (body) => {
    const saved = await api.patch<Challenge>(`/api/challenges/${challenge.id}`, body);
    await onSaved();
    return saved;
  };
  const times = {
    presentationSeconds: challenge.presentation_seconds,
    preparationSeconds: challenge.preparation_seconds,
  };
  return (
    <PropertyList title={t("challengeDetails")}>
      <TitleProperty
        challenge={challenge}
        // The published text is frozen for the company (H44).
        disabled={!canAdmin && challenge.visibility === "visible"}
        onSave={patch}
        onApproved={() => void onSaved()}
      />
      {canAdmin ? (
        <PublicationProperties
          visibility={challenge.visibility}
          availableFrom={challenge.available_from}
          hint={t("hintPublication")}
          onSave={patch}
        />
      ) : (
        challenge.visibility === "hidden" && (
          <Property label={t("publishAtLabel")}>
            {challenge.available_from
              ? formatEventDate(challenge.available_from, language, "dateTime")
              : t("challengeRevealedByOrganisation")}
          </Property>
        )
      )}
      {canAdmin && <MandatoryProperty challenge={challenge} onSave={patch} />}
      {canEditTiming ? (
        <ChallengeTimes times={times} challengeId={challenge.id} onSaved={onSaved} />
      ) : (
        configured(times).map(({ id, label, value, hint }) => (
          <Property key={id} label={label} hint={hint}>
            {value}
          </Property>
        ))
      )}
      <WaitingCapacityProperty challenge={challenge} canOpenQueue={canOpenQueue} onSave={patch} />
    </PropertyList>
  );
}

/** H46: a shared queue has one value for all its challenges, so it is only edited there. */
function WaitingCapacityProperty({
  challenge,
  canOpenQueue,
  onSave,
}: {
  challenge: Challenge;
  canOpenQueue: boolean;
  onSave: Patch;
}) {
  const { t } = useLocale();
  const { max_in_waiting_area: capacity, queue } = challenge;
  const label = t("waitingRoomCapacity");
  if (queue?.shared) {
    return (
      <Property label={label} hint={t("hintWaitingCapacityShared")}>
        <span>{capacity}</span>
        {canOpenQueue && (
          <Link href={`/queue/queues/${queue.id}`} className="underline underline-offset-2">
            {t("waitingCapacityChangeInQueue")}
          </Link>
        )}
      </Property>
    );
  }
  return (
    <NumberProperty
      label={label}
      hint={t("hintWaitingCapacity")}
      value={capacity}
      min={0}
      required
      onSave={(maxInWaitingArea) => onSave({ maxInWaitingArea })}
    />
  );
}

/** A dialog because the title has one text per language. */
function TitleProperty({
  challenge,
  disabled,
  onSave,
  onApproved,
}: {
  challenge: Challenge;
  disabled: boolean;
  onSave: Patch;
  onApproved: () => void;
}) {
  const { t, language } = useLocale();
  const savedToast = useSavedToast();
  const offerTranslations = useOfferTranslations();
  const saved = asI18n(challenge.title_i18n ?? challenge.title, textForDisplay(challenge.title));
  const [draft, setDraft] = useState<I18nText>(saved);
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const [pending, setPending] = useState(false);
  const dirty = open && JSON.stringify(draft) !== JSON.stringify(saved);
  useUnsavedChangesGuard(dirty);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!hasI18nText(draft)) {
      setMissing(true);
      return;
    }
    setPending(true);
    try {
      const { title_i18n: title } = await onSave({ titleI18n: trimmedI18n(draft) });
      savedToast(t("titleLabel"), () => onSave({ titleI18n: saved }));
      setOpen(false);
      offerTranslations({ type: "challenge", id: challenge.id, content: { title }, onApproved });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("actionFailedGeneric")), t("titleLabel"));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DialogProperty
        label={t("titleLabel")}
        value={textForDisplay(challenge.title_i18n ?? challenge.title, language)}
        disabled={disabled}
        onOpen={() => {
          setDraft(saved);
          setMissing(false);
          setOpen(true);
        }}
      />
      <SidePanelEditor
        open={open}
        pending={pending}
        dirty={dirty}
        title={t("editChallengeTitle")}
        onOpenChange={async (next) => {
          if (!next && (await confirmDiscardUnsavedChanges(dirty))) setOpen(false);
        }}
        footer={
          <SubmitButton form="challenge-title-form" pending={pending}>
            {t("saveChanges")}
          </SubmitButton>
        }
      >
        <form id="challenge-title-form" noValidate className="space-y-2" onSubmit={submit}>
          <MultilingualInput
            id="challenge-title"
            label={t("titleLabel")}
            required
            value={draft}
            errorId={missing ? "challenge-title-error" : undefined}
            onChange={(next) => {
              setDraft(next);
              setMissing(false);
            }}
          />
          {missing && (
            <FieldError id="challenge-title-error">{t("challengeTitleRequired")}</FieldError>
          )}
        </form>
      </SidePanelEditor>
    </>
  );
}

/** H44: turning it on enters every project at once and nothing takes them out, so it asks first. */
function MandatoryProperty({ challenge, onSave }: { challenge: Challenge; onSave: Patch }) {
  const { t } = useLocale();
  const savedToast = useSavedToast();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const mandatory = challenge.mandatory ?? false;
  const label = t("mandatoryChallengeProperty");
  return (
    <>
      <DialogProperty
        label={label}
        value={t(mandatory ? "booleanYes" : "booleanNo")}
        onOpen={() => setOpen(true)}
      />
      <AlertModal
        open={open}
        onOpenChange={setOpen}
        title={t(mandatory ? "mandatoryOffQuestion" : "mandatoryOnQuestion")}
        description={t(mandatory ? "mandatoryOffDesc" : "hintMandatoryChallenge")}
        cancelLabel={t("cancel")}
        confirmLabel={t(mandatory ? "mandatoryOffAction" : "mandatoryOnAction")}
        pending={pending}
        onConfirm={async () => {
          setPending(true);
          try {
            await onSave({ mandatory: !mandatory });
            savedToast(label);
            setOpen(false);
          } catch (err) {
            toast.error(apiErrorText(err, t, t("actionFailedGeneric")), label);
          } finally {
            setPending(false);
          }
        }}
      />
    </>
  );
}
