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

/** H68: how many slots each company may claim. */
export function ClaimLimitPopover() {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  function toggle(next: boolean) {
    setOpen(next);
    if (!next) return;
    sponsorSlotsApi
      .claimLimit()
      .then((settings) => setValue(String(settings.claimLimit)))
      .catch((err) =>
        toast.error(apiErrorText(err, t, t("couldNotSaveClaimLimit")), t("slotClaimLimit")),
      );
  }

  async function save() {
    setSaving(true);
    try {
      await sponsorSlotsApi.setClaimLimit(Number(value));
      setOpen(false);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveClaimLimit")), t("slotClaimLimit"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          {t("slotClaimLimit")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3">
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
      </PopoverContent>
    </Popover>
  );
}
