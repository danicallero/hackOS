"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";

type Company = { id: number; name: string; claimLimit: number | null };

/** H68: how many slots each company may claim, with an optional cap per company. */
export function ClaimLimitPopover() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [companies, setCompanies] = useState<Company[]>([]);
  const [saving, setSaving] = useState(false);

  const fail = (err: unknown) =>
    toast.error(apiErrorText(err, t, t("couldNotSaveClaimLimit")), t("slotClaimLimit"));

  function toggle(next: boolean) {
    setOpen(next);
    if (!next) return;
    sponsorSlotsApi
      .claimLimit()
      .then((settings) => setValue(String(settings.claimLimit)))
      .catch(fail);
    sponsorSlotsApi
      .companyLimits()
      .then((result) => setCompanies(result.companies))
      .catch(fail);
  }

  async function save() {
    setSaving(true);
    try {
      await sponsorSlotsApi.setClaimLimit(Number(value));
      setOpen(false);
    } catch (err) {
      fail(err);
    } finally {
      setSaving(false);
    }
  }

  async function saveCompany(company: Company, raw: string) {
    const claimLimit = raw.trim() === "" ? null : Number(raw);
    if (claimLimit === company.claimLimit) return;
    if (
      claimLimit !== null &&
      !(Number.isInteger(claimLimit) && claimLimit >= 1 && claimLimit <= 50)
    )
      return;
    try {
      await sponsorSlotsApi.setCompanyLimit(company.id, claimLimit);
      setCompanies((all) => all.map((c) => (c.id === company.id ? { ...c, claimLimit } : c)));
    } catch (err) {
      fail(err);
    }
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          {t("slotClaimLimit")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="slot-claim-limit">{t("slotClaimLimitPerCompany")}</Label>
          <div className="flex gap-2">
            <Input
              id="slot-claim-limit"
              type="number"
              min={1}
              max={50}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <Button
              size="sm"
              loading={saving}
              disabled={!(Number(value) >= 1 && Number(value) <= 50)}
              onClick={() => void save()}
            >
              {t("save")}
            </Button>
          </div>
        </div>
        {companies.length > 0 && (
          <div className="space-y-2">
            <p className="type-label">{t("slotClaimLimitByCompany")}</p>
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {companies.map((company) => (
                <li key={company.id} className="flex items-center justify-between gap-3">
                  <Label
                    htmlFor={`company-limit-${company.id}`}
                    className="min-w-0 truncate font-normal"
                  >
                    {company.name}
                  </Label>
                  <Input
                    id={`company-limit-${company.id}`}
                    type="number"
                    min={1}
                    max={50}
                    className="w-20"
                    placeholder={value}
                    defaultValue={company.claimLimit ?? ""}
                    onBlur={(e) => void saveCompany(company, e.target.value)}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
