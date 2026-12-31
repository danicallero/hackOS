"use client";

// H58

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArrowDownIcon } from "@phosphor-icons/react/dist/csr/ArrowDown";
import { ArrowUpIcon } from "@phosphor-icons/react/dist/csr/ArrowUp";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { BackLink } from "@/components/common/back-link";
import { ContextualSaveBar } from "@/components/common/contextual-save-bar";
import { EmptyState } from "@/components/common/empty-state";
import { MultilingualInput } from "@/components/common/multilingual-input";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { useOfferTranslations } from "@/components/common/saved-translation-review";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import {
  type FaqItem,
  FaqItemsDisplay,
  type SponsorFaqResponse,
} from "@/components/common/sponsor-faq";
import { TranslateButton } from "@/components/common/translation-review";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSaveError } from "@/hooks/use-save-error";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { textForDisplay } from "@/lib/challenges";
import { useLocale } from "@/lib/i18n";
import { EMPTY_I18N } from "@/lib/i18n-text";
import { useCan, useMe } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { toast } from "@/lib/toast";
import { applyReviewedTexts, reviewTextsOf } from "@/lib/translations";

export default function SponsorFaqPage() {
  const { t } = useLocale();
  const me = useMe();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const isSponsorRep = Boolean(me?.isSponsorRep);
  const router = useRouter();
  const offerTranslations = useOfferTranslations();

  const [items, setItems] = useState<FaqItem[] | null>(null);
  const [draft, setDraft] = useState<FaqItem[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  // Remounts the editor on discard, so row state never outlives its row.
  const [revision, setRevision] = useState(0);
  const dirty = items !== null && JSON.stringify(draft) !== JSON.stringify(items);
  useUnsavedChangesGuard(dirty, { guardBrowserBack: true });
  const { saveError, failSave, clearSaveError } = useSaveError(draft);

  const load = useCallback(() => {
    setError(null);
    return api
      .get<SponsorFaqResponse>("/api/sponsor-faq")
      .then((r) => {
        setItems(r.items);
        setDraft(r.items);
      })
      .catch((err) => {
        setError(err);
      });
  }, []);

  useEffect(() => {
    if (canManage) void load();
  }, [canManage, load]);

  // Sponsors read the FAQ on their company's overview; old links land there.
  useEffect(() => {
    if (!canManage && isSponsorRep) router.replace(sponsorLogisticsHref("company"));
  }, [canManage, isSponsorRep, router]);

  if (!canManage) return isSponsorRep ? null : <AccessDenied ask={t("sponsorsAccessDeniedDesc")} />;
  if (error)
    return (
      <PageState
        title={t("sponsorFaq")}
        description={apiErrorText(error, t, t("couldNotLoadSponsorFaq"))}
        error={error}
        onRetry={load}
      />
    );
  if (items === null)
    return (
      <PageLayout>
        <PageHeader
          context={<BackLink href="/enterprises" label={t("enterprises")} />}
          title={t("companyFaqTitle")}
        />
        <SkeletonRegion>
          <SkeletonRows rows={4} meta />
        </SkeletonRegion>
      </PageLayout>
    );

  async function save() {
    setSaving(true);
    clearSaveError();
    try {
      const r = await api.put<SponsorFaqResponse>("/api/sponsor-faq", { items: draft });
      setItems(r.items);
      setDraft(r.items);
      toast.success(t("saved"), { compactTitle: t("toastSaveFaq") });
      offerTranslations({
        type: "sponsor_faq",
        id: 1,
        content: { items: r.items },
        onApproved: (approved) => {
          const applyTo = (current: FaqItem[]) =>
            applyReviewedTexts({ items: current }, approved).items;
          setItems((current) => current && applyTo(current));
          setDraft(applyTo);
        },
      });
    } catch (err) {
      failSave(apiErrorText(err, t, t("couldNotSaveSponsorFaq")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageLayout width="reading">
      <PageHeader
        context={<BackLink href="/enterprises" label={t("enterprises")} />}
        title={t("companyFaqTitle")}
        secondaryActions={
          draft.length > 0 ? (
            <>
              {!preview && (
                <TranslateButton
                  texts={reviewTextsOf(draft, t)}
                  onApply={(approved) =>
                    setDraft((current) => applyReviewedTexts(current, approved))
                  }
                />
              )}
              <Button type="button" variant="outline" onClick={() => setPreview(!preview)}>
                {preview ? t("editFaq") : t("viewAsSponsor")}
              </Button>
            </>
          ) : undefined
        }
      />
      {preview ? (
        <FaqItemsDisplay items={draft} />
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <FaqItemBuilder key={revision} items={draft} onChange={setDraft} />
          <ContextualSaveBar
            dirty={dirty}
            pending={saving}
            error={saveError}
            onDiscard={() => {
              setDraft(items);
              setRevision(revision + 1);
            }}
          />
        </form>
      )}
    </PageLayout>
  );
}

function emptyItem(): FaqItem {
  return { kind: "qa", heading: { ...EMPTY_I18N }, body: { ...EMPTY_I18N } };
}

function FaqItemBuilder({
  items,
  onChange,
}: {
  items: FaqItem[];
  onChange: (items: FaqItem[]) => void;
}) {
  const { t, language } = useLocale();
  const nameOf = (item: FaqItem, index: number) =>
    textForDisplay(item.heading, language) || String(index + 1);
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

  const add = (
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
  );

  if (items.length === 0)
    return <EmptyState art="list" title={t("noFaqItemsTitle")} action={add} />;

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
                label={`${t("moveUp")}: ${nameOf(item, index)}`}
                disabled={index === 0}
                onClick={() => swap(index, index - 1)}
              >
                <ArrowUpIcon aria-hidden="true" />
              </IconButton>
              <IconButton
                type="button"
                variant="ghost"
                label={`${t("moveDown")}: ${nameOf(item, index)}`}
                disabled={index === items.length - 1}
                onClick={() => swap(index, index + 1)}
              >
                <ArrowDownIcon aria-hidden="true" />
              </IconButton>
              <IconButton
                type="button"
                variant="ghost"
                label={`${t("remove")}: ${nameOf(item, index)}`}
                onClick={() => {
                  setKeys(keys.filter((_, i) => i !== index));
                  onChange(items.filter((_, i) => i !== index));
                }}
              >
                <TrashIcon aria-hidden="true" />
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
      <div className="pt-6">{add}</div>
    </div>
  );
}
