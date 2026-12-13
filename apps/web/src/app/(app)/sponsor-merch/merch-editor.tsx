"use client";

import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EntityCombobox } from "@/components/common/entity-combobox";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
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
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

export type Location = "totebag" | "stand";
export type Company = { id: number; name: string };
export type Draft = {
  id?: number;
  enterpriseId: number;
  location: Location;
  item: string;
  observations: string;
};

export function MerchEditor({
  initial,
  companies,
  onClose,
  onSaved,
}: {
  initial: Draft;
  companies: Company[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const dirty = (Object.keys(draft) as (keyof Draft)[]).some((key) => draft[key] !== initial[key]);
  useUnsavedChangesGuard(dirty);

  async function close() {
    if (!pending && (await confirmDiscardUnsavedChanges(dirty))) onClose();
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const path = `/api/enterprises/${draft.enterpriseId}/merch`;
    const body = { location: draft.location, item: draft.item, observations: draft.observations };
    try {
      if (draft.id) await api.put(`${path}/${draft.id}`, body);
      else await api.post(path, body);
      await onSaved();
    } catch (err) {
      setError(err);
      setPending(false);
    }
  }

  return (
    <SidePanelEditor
      open
      onOpenChange={(open) => {
        if (!open) void close();
      }}
      title={t(draft.id ? "merchEdit" : "merchAdd")}
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={() => void close()}>
            {t("cancel")}
          </Button>
          <Button type="submit" form="merch-form" loading={pending}>
            {t("save")}
          </Button>
        </>
      }
    >
      <form id="merch-form" onSubmit={save} className="space-y-4">
        {companies.length > 1 && (
          <div className="space-y-2">
            <Label htmlFor="merch-company">{t("merchCompany")}</Label>
            <EntityCombobox
              id="merch-company"
              inDialog
              className="w-full"
              disabled={Boolean(draft.id)}
              options={companies}
              value={String(draft.enterpriseId)}
              onChange={(value) => {
                if (value) setDraft({ ...draft, enterpriseId: Number(value) });
              }}
              getId={(company) => company.id}
              getLabel={(company) => company.name}
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="merch-item">{t("merchItem")}</Label>
          <Input
            id="merch-item"
            required
            maxLength={500}
            value={draft.item}
            onChange={(e) => setDraft({ ...draft, item: e.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="merch-location">{t("merchLocation")}</Label>
          <Select
            value={draft.location}
            onValueChange={(location: Location) => setDraft({ ...draft, location })}
          >
            <SelectTrigger id="merch-location" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="totebag">{t("merchTotebag")}</SelectItem>
              <SelectItem value="stand">{t("merchStand")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="merch-observations">{t("merchObservations")}</Label>
          <Textarea
            id="merch-observations"
            rows={5}
            maxLength={5000}
            value={draft.observations}
            onChange={(e) => setDraft({ ...draft, observations: e.target.value })}
          />
        </div>
        {error ? <ContextualError message={apiErrorText(error, t, t("merchSaveError"))} /> : null}
      </form>
    </SidePanelEditor>
  );
}
