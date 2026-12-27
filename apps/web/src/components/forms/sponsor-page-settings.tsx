"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { DateTimeInput } from "@/components/common/datetime-input";
import { Modal } from "@/components/common/modal";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import type { SponsorPage, SponsorPageKey } from "@/lib/sponsor-page";
import { toast } from "@/lib/toast";
import { applyReviewedTexts } from "@/lib/translations";

/** H71 */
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
  const offerTranslations = useOfferTranslations();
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
      let saved = await api.put<SponsorPage>(path, { body: draft, dueDate: dueDate || null });
      onChange(saved);
      setEditing(false);
      offerTranslations({
        type: "sponsor_page",
        id: page,
        content: { body: saved.body },
        onApproved: (approved) => {
          saved = applyReviewedTexts(saved, approved);
          onChange(saved);
        },
      });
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
        pending={pending}
        onOpenChange={setEditing}
        title={t("sponsorPageEditInstructions")}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              {t("cancel")}
            </Button>
            <Button type="button" onClick={save} loading={pending}>
              {t("saveInstructions")}
            </Button>
          </>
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
            <Label htmlFor={`${page}-due-on`}>{t("sponsorPageDueOn")}</Label>
            <DateTimeInput
              id={`${page}-due-on`}
              type="date"
              value={dueDate}
              onChange={(value) => setDueOn(value.slice(0, 10))}
              onClear={() => setDueOn("")}
            />
          </div>
          {error ? (
            <ContextualError message={apiErrorText(error, t, t("sponsorPageSaveError"))} />
          ) : null}
        </div>
      </Modal>
    </>
  );
}
