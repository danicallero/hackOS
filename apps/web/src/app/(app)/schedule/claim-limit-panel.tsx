"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoadFailure } from "@/components/common/load-failure";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { SkeletonForm, SkeletonRegion } from "@/components/common/skeletons";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { ApiError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { sponsorSlotsApi } from "@/lib/sponsor-slots";
import { toast } from "@/lib/toast";

type Company = { id: number; name: string; claimLimit: number | null };

const validLimit = (raw: string) => {
  const value = Number(raw);
  return raw.trim() !== "" && Number.isInteger(value) && value >= 1 && value <= 50;
};

/** H68 */
export function ClaimLimitPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLocale();
  const [saved, setSaved] = useState<{ limit: string; companies: Company[] } | null>(null);
  const [limit, setLimit] = useState("");
  const [companyLimits, setCompanyLimits] = useState<Record<number, string>>({});
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async ({ keepDraft = false } = {}) => {
    setLoadError(null);
    try {
      const [settings, { companies }] = await Promise.all([
        sponsorSlotsApi.claimLimit(),
        sponsorSlotsApi.companyLimits(),
      ]);
      setSaved({ limit: String(settings.claimLimit), companies });
      if (keepDraft) return;
      setLimit(String(settings.claimLimit));
      setCompanyLimits(
        Object.fromEntries(
          companies.map((c) => [c.id, c.claimLimit === null ? "" : String(c.claimLimit)]),
        ),
      );
    } catch (err) {
      setLoadError(err);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const changedCompanies = (saved?.companies ?? []).filter(
    (company) =>
      (companyLimits[company.id] ?? "") !==
      (company.claimLimit === null ? "" : String(company.claimLimit)),
  );
  const dirty = saved !== null && (limit !== saved.limit || changedCompanies.length > 0);
  const invalidField = !validLimit(limit)
    ? "slot-claim-limit"
    : changedCompanies
        .filter((company) => {
          const raw = companyLimits[company.id] ?? "";
          return raw.trim() !== "" && !validLimit(raw);
        })
        .map((company) => `company-limit-${company.id}`)[0];
  useUnsavedChangesGuard(open && dirty);

  const latest = useRef({ dirty, saving });
  latest.current = { dirty, saving };
  async function requestClose() {
    if (latest.current.saving) return;
    if (!(await confirmDiscardUnsavedChanges(latest.current.dirty))) return;
    onClose();
  }

  async function save() {
    if (!saved) return;
    if (invalidField) {
      document.getElementById(invalidField)?.focus();
      return;
    }
    setSaving(true);
    try {
      if (limit !== saved.limit) await sponsorSlotsApi.setClaimLimit(Number(limit));
      for (const company of changedCompanies) {
        const raw = companyLimits[company.id] ?? "";
        await sponsorSlotsApi.setCompanyLimit(company.id, raw.trim() === "" ? null : Number(raw));
      }
      onClose();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveClaimLimit")), t("slotClaimLimit"));
      await load({ keepDraft: true });
    } finally {
      setSaving(false);
    }
  }

  const _transient =
    !(loadError instanceof ApiError) || loadError.status >= 500 || loadError.status === 429;

  return (
    <SidePanelEditor
      open={open}
      pending={saving}
      dirty={dirty}
      onOpenChange={(next) => {
        if (!next) void requestClose();
      }}
      title={t("slotClaimLimit")}
      fitContent
      footer={
        <>
          <Button variant="outline" disabled={saving} onClick={() => void requestClose()}>
            {t("cancel")}
          </Button>
          <SubmitButton pending={saving} disabled={!dirty} onClick={() => void save()}>
            {t("save")}
          </SubmitButton>
        </>
      }
    >
      {loadError && !saved ? (
        <LoadFailure title={t("couldNotLoadClaimLimit")} error={loadError} onRetry={() => load()} />
      ) : !saved ? (
        <SkeletonRegion>
          <SkeletonForm fields={3} />
        </SkeletonRegion>
      ) : (
        <div className="grid grid-cols-[minmax(0,max-content)_5rem] items-center gap-x-4 gap-y-2">
          <Label htmlFor="slot-claim-limit" required>
            {t("slotClaimLimitPerCompany")}
          </Label>
          <Input
            id="slot-claim-limit"
            aria-required
            type="number"
            min={1}
            max={50}
            value={limit}
            aria-invalid={!validLimit(limit)}
            aria-describedby={validLimit(limit) ? undefined : "slot-claim-limit-error"}
            onChange={(e) => setLimit(e.target.value)}
          />
          {!validLimit(limit) && (
            <FieldError id="slot-claim-limit-error" className="col-span-2">
              {t("timingRangeError", { min: 1, max: 50 })}
            </FieldError>
          )}
          {saved.companies.length > 0 && (
            <>
              <h3
                id="slot-claim-limit-companies"
                className="type-label col-span-2 pt-(--space-related)"
              >
                {t("slotClaimLimitByCompany")}
              </h3>
              <ul
                aria-labelledby="slot-claim-limit-companies"
                className="col-span-2 grid grid-cols-subgrid gap-y-2"
              >
                {saved.companies.map((company) => {
                  const raw = companyLimits[company.id] ?? "";
                  const invalid = raw.trim() !== "" && !validLimit(raw);
                  return (
                    <li key={company.id} className="col-span-2 grid grid-cols-subgrid items-center">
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
                        placeholder={limit}
                        value={raw}
                        aria-invalid={invalid}
                        aria-describedby={invalid ? `company-limit-${company.id}-error` : undefined}
                        onChange={(e) =>
                          setCompanyLimits((all) => ({ ...all, [company.id]: e.target.value }))
                        }
                      />
                      {invalid && (
                        <FieldError id={`company-limit-${company.id}-error`} className="col-span-2">
                          {t("timingRangeError", { min: 1, max: 50 })}
                        </FieldError>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </SidePanelEditor>
  );
}
