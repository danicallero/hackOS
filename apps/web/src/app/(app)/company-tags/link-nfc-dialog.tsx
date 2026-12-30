"use client";

import { useEffect, useId, useState } from "react";
import { Modal } from "@/components/common/modal";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import {
  LABEL_MAX,
  normalizeUid,
  type StandSummary,
  type StandTag,
  standTagInUseKey,
  UID_PATTERN,
} from "@/lib/stands";
import { toast } from "@/lib/toast";

/**
 * #935: validated like badges. A wristband that is or was a badge, or another
 * company's tag, is refused.
 */
export function LinkNfcDialog<S extends Pick<StandSummary, "enterpriseId" | "name">>({
  stand,
  onOpenChange,
  onLinked,
}: {
  stand: S | null;
  onOpenChange: (open: boolean) => void;
  onLinked: (stand: S, tag: StandTag) => void;
}) {
  const { t } = useLocale();
  const inputId = useId();
  const labelId = useId();
  const [uid, setUid] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (stand) {
      setUid("");
      setLabel("");
      setError(null);
    }
  }, [stand]);

  const dirty = stand !== null && (uid.trim() !== "" || label.trim() !== "");
  useUnsavedChangesGuard(dirty);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stand) return;
    if (!uid.trim()) {
      setError(t("fieldRequired"));
      return;
    }
    const normalized = normalizeUid(uid);
    if (!UID_PATTERN.test(normalized)) {
      setError(t("standTagInvalidUid"));
      return;
    }
    setPending(true);
    try {
      const tag = await api.post<StandTag>(`/api/enterprises/${stand.enterpriseId}/stand-tags`, {
        kind: "nfc",
        uid: normalized,
        ...(label.trim() ? { label: label.trim() } : {}),
      });
      toast.success(t("standNfcLinked", { name: stand.name }), {
        compactTitle: t("standTagLinkNfc"),
      });
      onLinked(stand, tag);
    } catch (err) {
      const inUse = standTagInUseKey(err);
      if (inUse) setError(t(inUse));
      else toast.error(apiErrorText(err, t, t("standTagCouldNotAdd")), t("standTagLinkNfc"));
    } finally {
      setPending(false);
    }
  }

  async function close() {
    if (await confirmDiscardUnsavedChanges(dirty)) onOpenChange(false);
  }

  return (
    <Modal
      open={stand !== null}
      pending={pending}
      dirty={dirty}
      onOpenChange={(open) => (open ? onOpenChange(true) : void close())}
      title={stand ? t("standLinkNfcTo", { name: stand.name }) : t("standTagLinkNfc")}
      size="sm"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={() => void close()}>
            {t("cancel")}
          </Button>
          <SubmitButton form="link-nfc-form" pending={pending}>
            {t("standTagLinkNfc")}
          </SubmitButton>
        </>
      }
    >
      <form id="link-nfc-form" onSubmit={submit} noValidate className="space-y-4 pb-1">
        <div className="space-y-2">
          <Label htmlFor={inputId} required>
            {t("standTagUid")}
          </Label>
          <Input
            id={inputId}
            aria-required
            value={uid}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            placeholder={`${t("egPrefix")} 04A1B2C3D4E5F6`}
            className="font-mono"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${inputId}-error` : undefined}
            disabled={pending}
            onChange={(event) => {
              setUid(event.target.value);
              setError(null);
            }}
          />
          {error && <FieldError id={`${inputId}-error`}>{error}</FieldError>}
        </div>
        <div className="space-y-2">
          <Label htmlFor={labelId}>{t("standTagLabel")}</Label>
          <Input
            id={labelId}
            value={label}
            maxLength={LABEL_MAX}
            autoComplete="off"
            placeholder={t("standTagNamePlaceholder")}
            disabled={pending}
            onChange={(event) => setLabel(event.target.value)}
          />
        </div>
      </form>
    </Modal>
  );
}
