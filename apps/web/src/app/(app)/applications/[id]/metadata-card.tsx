"use client";

// H11

import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useEffect, useId, useState } from "react";
import { FormActions } from "@/components/common/form-actions";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Hint } from "@/components/ui/hint";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useSaveError } from "@/hooks/use-save-error";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import type { ApplicationForm } from "@/lib/applications";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { ApplicationProperties } from "./application-properties";

export function MetadataCard({
  form,
  onSaved,
  onDirtyChange,
}: {
  form: ApplicationForm;
  onSaved: () => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const id = useId();
  const saved = form.description ?? "";
  const [edit, setEdit] = useState<string | null>(null);
  const description = edit ?? saved;
  const dirty = description !== saved;
  const [pending, setPending] = useState(false);
  const { saveError, failSave } = useSaveError(description);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      // Audited server-side (H11, H53).
      await api.patch<ApplicationForm>(`/api/applications/${form.id}`, {
        description: description.trim() || null,
      });
      await onSaved();
      setEdit(null);
      toast.success(t("formUpdated"), { compactTitle: t("toastSaveForm") });
    } catch (err) {
      failSave(apiErrorText(err, t, t("couldNotSaveForm")));
    } finally {
      setPending(false);
    }
  }

  return (
    <PageSection prominent namedBy="index" title={t("builderBasics")}>
      <ApplicationProperties form={form} onSaved={onSaved} />
      <form noValidate className="space-y-2 pt-(--space-within-section)" onSubmit={submit}>
        <Label htmlFor={id}>{t("descriptionLabel")}</Label>
        <Hint id={`${id}-hint`}>{t("shownToApplicants")}</Hint>
        <Textarea
          id={id}
          rows={2}
          aria-describedby={`${id}-hint`}
          value={description}
          onChange={(event) => setEdit(event.target.value)}
        />
        <div className="form-action-footer">
          {saveError && !pending && (
            <FieldError className="mb-(--space-related)">{saveError}</FieldError>
          )}
          <FormActions
            pending={pending}
            disabled={!dirty}
            state={saveError ? "error" : dirty ? "unsaved" : "saved"}
          />
        </div>
      </form>
    </PageSection>
  );
}

export function ApplicationDangerZone({ onDelete }: { onDelete: () => void }) {
  const { t } = useLocale();

  return (
    <PageSection prominent namedBy="index" title={t("dangerZone")}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h3 className="type-subheading text-foreground">{t("deleteApplicationForm")}</h3>
          <p className="text-muted-foreground text-pretty text-sm">
            {t("deleteApplicationFormDesc")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="text-destructive sm:shrink-0"
          onClick={onDelete}
        >
          <TrashIcon aria-hidden="true" />
          {t("deleteApplication")}
        </Button>
      </div>
    </PageSection>
  );
}
