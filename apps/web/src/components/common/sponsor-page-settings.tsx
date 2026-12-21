"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useState } from "react";
import { DateTimeInput } from "@/components/common/datetime-input";
import { FieldError } from "@/components/common/form-rows";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { MultilingualInput } from "@/components/common/questionnaire-builder";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { type I18nText, useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

/** `dueDate` is the organisation's deadline for the page, `YYYY-MM-DD` (H71, H73). */
export type SponsorPage = { body: I18nText; shared: boolean; dueDate: string | null };
export type SponsorPageKey = "challenges" | "merch" | "schedule";

/** H71: the header gear holding a planning page's sharing switch, and its instructions and deadline editor. */
export function SponsorPageSettings({
  page,
  settings,
  canManage,
  onChange,
}: {
  page: SponsorPageKey;
  settings: SponsorPage;
  canManage: boolean;
  onChange: (settings: SponsorPage) => void;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(settings.body);
  const [dueDate, setDueOn] = useState(settings.dueDate ?? "");
  const [error, setError] = useState<unknown>(null);
  const path = `/api/sponsor-pages/${page}`;
  if (!canManage) return null;

  async function share(shared: boolean) {
    setPending(true);
    try {
      onChange(await api.put<SponsorPage>(path, { shared }));
    } catch (err) {
      toast.error(apiErrorText(err, t, t("sponsorPageSaveError")), t("visibleToOtherCompanies"));
    } finally {
      setPending(false);
    }
  }

  async function save() {
    setPending(true);
    setError(null);
    try {
      onChange(await api.put<SponsorPage>(path, { body: draft, dueDate: dueDate || null }));
      setEditing(false);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t("sponsorPageSettings")} variant="outline">
            <GearSixIcon aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            className="pl-8"
            onSelect={() => {
              setDraft(settings.body);
              setDueOn(settings.dueDate ?? "");
              setError(null);
              setEditing(true);
            }}
          >
            <PencilSimpleIcon aria-hidden="true" className="absolute left-2" />
            {t("sponsorPageEditInstructions")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={settings.shared}
            disabled={pending}
            onCheckedChange={share}
            // Stays open so the new state is visible where it was set.
            onSelect={(event) => event.preventDefault()}
          >
            {t("visibleToOtherCompanies")}
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Modal
        open={editing}
        onOpenChange={(open) => {
          if (!pending) setEditing(open);
        }}
        title={t("sponsorPageEditInstructions")}
        footer={
          <Button type="button" onClick={save} loading={pending}>
            {t("save")}
          </Button>
        }
      >
        <div className="space-y-2 p-1">
          <MultilingualInput
            label={t("sponsorPageInstructions")}
            textarea
            value={draft}
            onChange={setDraft}
          />
          <div className="space-y-2 pt-3">
            <label htmlFor={`${page}-due-on`} className="type-label">
              {t("sponsorPageDueOn")}
            </label>
            <DateTimeInput
              id={`${page}-due-on`}
              type="date"
              value={dueDate}
              onChange={(value) => setDueOn(value.slice(0, 10))}
              onClear={() => setDueOn("")}
            />
          </div>
          {error ? (
            <FieldError className="pb-0">
              {apiErrorText(error, t, t("sponsorPageSaveError"))}
            </FieldError>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
