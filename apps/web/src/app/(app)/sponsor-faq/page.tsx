"use client";

// H58

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { MultilingualInput } from "@/components/common/questionnaire-builder";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import {
  type FaqItem,
  FaqItemsDisplay,
  type SponsorFaqResponse,
} from "@/components/common/sponsor-faq";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Surface } from "@/components/ui/surface";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import { useCan, useMe } from "@/lib/session";
import { toast } from "@/lib/toast";

export default function SponsorFaqPage() {
  const { t } = useLocale();
  const me = useMe();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const isSponsorRep = Boolean(me?.isSponsorRep);
  const router = useRouter();

  const [items, setItems] = useState<FaqItem[] | null>(null);
  const [draft, setDraft] = useState<FaqItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);

  const load = useCallback(() => {
    setError(null);
    api
      .get<SponsorFaqResponse>("/api/sponsor-faq")
      .then((r) => {
        setItems(r.items);
        setDraft(r.items);
      })
      .catch((err) => {
        setError(apiErrorText(err, t, t("couldNotLoadSponsorFaq")));
      });
  }, [t]);

  useEffect(() => {
    if (canManage) load();
  }, [canManage, load]);

  // Sponsors read the FAQ on their company's overview; old links land there.
  useEffect(() => {
    if (!canManage && isSponsorRep) router.replace("/enterprises");
  }, [canManage, isSponsorRep, router]);

  if (!canManage) return isSponsorRep ? null : <AccessDenied ask={t("sponsorFaq")} />;
  if (error) return <PageState title={t("sponsorFaq")} description={error} onRetry={load} />;
  if (items === null)
    return (
      <PageLayout>
        <PageHeader
          context={<BackLink href="/enterprises" label={t("enterprises")} />}
          title={t("sponsorPortalSettings")}
        />
        <SkeletonRegion>
          <SkeletonRows rows={4} meta />
        </SkeletonRegion>
      </PageLayout>
    );

  async function save() {
    setSaving(true);
    try {
      const r = await api.put<SponsorFaqResponse>("/api/sponsor-faq", { items: draft });
      setItems(r.items);
      setDraft(r.items);
      toast.success(t("saved"), { compactTitle: t("toastSaveFaq") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotSaveSponsorFaq")), t("toastSaveFaq"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageLayout>
      <PageHeader
        context={<BackLink href="/enterprises" label={t("enterprises")} />}
        title={t("sponsorPortalSettings")}
        secondaryActions={
          <Button type="button" variant="outline" onClick={() => setPreview(!preview)}>
            {preview ? t("editFaq") : t("viewAsSponsor")}
          </Button>
        }
      />
      <Surface padding="default">
        {!preview ? (
          <FaqItemBuilder items={draft} onChange={setDraft} onSave={save} saving={saving} />
        ) : (
          <FaqItemsDisplay items={draft} />
        )}
      </Surface>
    </PageLayout>
  );
}

function emptyItem(): FaqItem {
  return { kind: "qa", heading: { ...EMPTY_I18N }, body: { ...EMPTY_I18N } };
}

function FaqItemBuilder({
  items,
  onChange,
  onSave,
  saving,
}: {
  items: FaqItem[];
  onChange: (items: FaqItem[]) => void;
  onSave: () => void;
  saving: boolean;
}) {
  const { t } = useLocale();
  // Each row's writing language is component state, so its key must move with the row.
  const nextKey = useRef(items.length);
  const [keys, setKeys] = useState(() => items.map((_, index) => index));

  function swap(a: number, b: number) {
    const move = <T,>(list: T[]) => {
      const next = [...list];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    };
    setKeys(move);
    onChange(move(items));
  }

  function update(index: number, patch: Partial<FaqItem>) {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  return (
    <div className="divide-y">
      {items.map((item, index) => (
        <div key={keys[index]} className="space-y-3 py-6 first:pt-0">
          <div className="flex items-center justify-between gap-2">
            <Select
              value={item.kind}
              onValueChange={(kind) => update(index, { kind: kind as FaqItem["kind"] })}
            >
              <SelectTrigger className="w-48" aria-label={t("kindLabel")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="qa">{t("faqKindQa")}</SelectItem>
                <SelectItem value="text">{t("faqKindText")}</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center">
              <IconButton
                type="button"
                variant="ghost"
                label={t("moveUp")}
                disabled={index === 0}
                onClick={() => swap(index, index - 1)}
              >
                <ArrowUpIcon aria-hidden="true" className="size-4" />
              </IconButton>
              <IconButton
                type="button"
                variant="ghost"
                label={t("moveDown")}
                disabled={index === items.length - 1}
                onClick={() => swap(index, index + 1)}
              >
                <ArrowDownIcon aria-hidden="true" className="size-4" />
              </IconButton>
              <IconButton
                type="button"
                variant="ghost"
                label={t("remove")}
                onClick={() => {
                  setKeys(keys.filter((_, i) => i !== index));
                  onChange(items.filter((_, i) => i !== index));
                }}
              >
                <XIcon aria-hidden="true" className="size-4" />
              </IconButton>
            </div>
          </div>
          <MultilingualInput
            label={item.kind === "qa" ? t("faqQuestionLabel") : t("faqBlockTitleLabel")}
            value={item.heading}
            onChange={(heading) => update(index, { heading })}
          />
          <MultilingualInput
            label={item.kind === "qa" ? t("faqAnswerLabel") : t("faqBlockBodyLabel")}
            textarea
            value={item.body}
            onChange={(body) => update(index, { body })}
          />
        </div>
      ))}
      <div className="flex items-center justify-between gap-2 pt-6">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setKeys([...keys, nextKey.current++]);
            onChange([...items, emptyItem()]);
          }}
        >
          <PlusIcon aria-hidden="true" className="size-4" />
          {t("addFaqItem")}
        </Button>
        <SubmitButton pending={saving} onClick={onSave}>
          {t("save")}
        </SubmitButton>
      </div>
    </div>
  );
}
