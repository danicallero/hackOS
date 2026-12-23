"use client";

// H50

import {
  type ContentText,
  type ContentType,
  TRANSLATION_CAPABILITIES,
  TRANSLATION_SOURCE_ORDER,
  type TranslatableContent,
} from "@hackos/shared/translation";
import { CircleHalfIcon } from "@phosphor-icons/react/dist/csr/CircleHalf";
import { TagIcon } from "@phosphor-icons/react/dist/csr/Tag";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { TranslationReview } from "@/components/common/translation-review";
import { useHeldList } from "@/hooks/use-held-list";
import { useListSearch } from "@/hooks/use-list-search";
import { useServerResource } from "@/hooks/use-server-resource";
import { useTranslationAvailable } from "@/hooks/use-translation-available";
import { type Translate, useLocale } from "@/lib/i18n";
import { matchesSearch } from "@/lib/search-text";
import { useSessionContext } from "@/lib/session";
import { CONTENT_TYPE_LABELS, contentFieldLabel, translationsApi } from "@/lib/translations";
import { useOverlayPresence } from "@/lib/use-overlay-presence";

const rowId = (item: TranslatableContent) => `${item.type}:${item.id}`;

const SPONSOR_PAGES = {
  challenges: "challenges",
  merch: "sponsorMerch",
  schedule: "navActivities",
} as const;

function contentName(item: TranslatableContent, t: Translate): string {
  if (item.type === "sponsor_page")
    return t(SPONSOR_PAGES[item.id as keyof typeof SPONSOR_PAGES] ?? "sponsorPageInstructions");
  return item.label || t(CONTENT_TYPE_LABELS[item.type]);
}

const count = (item: TranslatableContent, state: "missing" | "outdated") =>
  item.texts.reduce((total, text) => total + text[state].length, 0);
const isPending = (item: TranslatableContent) =>
  count(item, "missing") + count(item, "outdated") > 0;

/** The languages with texts in this state, with how many when there are several. */
function languagesIn(item: TranslatableContent, state: "missing" | "outdated"): string {
  return TRANSLATION_SOURCE_ORDER.flatMap((language) => {
    const texts = item.texts.filter((text) => text[state].includes(language)).length;
    if (texts === 0) return [];
    return [
      item.texts.length === 1 ? language.toUpperCase() : `${language.toUpperCase()} ${texts}`,
    ];
  }).join(", ");
}

const searchText = (item: TranslatableContent, t: Translate) =>
  [contentName(item, t), ...item.texts.flatMap((text) => Object.values(text.values))].join(" ");

export default function TranslationsPage() {
  const { t } = useLocale();
  const canReview = useSessionContext().canAny(...TRANSLATION_CAPABILITIES);
  const available = useTranslationAvailable();
  const search = useListSearch();
  const [scope, setScope] = useState("pending");
  const [type, setType] = useState("all");
  const [selected, setSelected] = useState<TranslatableContent | null>(null);
  const review = useOverlayPresence(selected);
  const { data, error, loading, reload, refresh } = useServerResource(
    ["translations", "content"],
    (signal) => translationsApi.content(signal),
    { enabled: canReview },
  );
  const items = data?.items ?? [];
  const held = useHeldList(
    items.filter(
      (item) =>
        (scope === "all" || isPending(item)) &&
        (type === "all" || item.type === type) &&
        matchesSearch(searchText(item, t), search.query),
    ),
    rowId,
    { scope: `${scope}:${type}:${search.query}`, source: items },
  );

  if (!canReview) return <AccessDenied ask={t("translationsAccessDeniedDesc")} />;

  const columns: Column<TranslatableContent>[] = [
    {
      id: "content",
      header: t("contentTabLabel"),
      sortValue: (item) => contentName(item, t).toLowerCase(),
      cell: (item) => (
        <div className="min-w-0">
          <p className="truncate type-row-title">{contentName(item, t)}</p>
          <p {...ROW_META}>{t(CONTENT_TYPE_LABELS[item.type])}</p>
        </div>
      ),
    },
    {
      id: "missing",
      header: t("translationMissing"),
      width: "w-52",
      className: "tabular-nums",
      sortValue: (item) => count(item, "missing"),
      cell: (item) => languagesIn(item, "missing"),
    },
    {
      id: "outdated",
      header: t("translationOutdated"),
      width: "w-52",
      className: "tabular-nums",
      sortValue: (item) => count(item, "outdated"),
      cell: (item) => languagesIn(item, "outdated"),
    },
  ];
  const types = [...new Set(items.map((item) => item.type))];
  const filtered = Boolean(search.query) || type !== "all";
  const subject = review.value;

  return (
    <PageLayout width="workspace">
      {data && error ? <StaleDataNotice error={error} onRetry={reload} /> : null}
      <PageHeader title={t("translationsTitle")} />
      <div className="space-y-4">
        <ListToolbar
          search={{
            label: t("searchTranslations"),
            value: search.value,
            onValueChange: search.setValue,
          }}
          filters={[
            {
              id: "scope",
              label: t("statusColumn"),
              icon: CircleHalfIcon,
              type: "single",
              value: scope,
              resetValue: "pending",
              onChange: setScope,
              options: [
                { value: "pending", label: t("pendingShort") },
                { value: "all", label: t("viewAll") },
              ],
            },
            {
              id: "type",
              label: t("colType"),
              icon: TagIcon,
              type: "single",
              value: type,
              resetValue: "all",
              onChange: setType,
              options: [
                ...types.map((value: ContentType) => ({
                  value,
                  label: t(CONTENT_TYPE_LABELS[value]),
                })),
                { value: "all", label: t("viewAll") },
              ],
            },
          ]}
        />
        <DataTable
          label={t("translationsTitle")}
          columns={columns}
          data={held.items}
          getRowId={rowId}
          skeletonMeta
          loading={loading}
          error={
            error && !data
              ? { title: t("couldNotLoadTranslations"), cause: error, onRetry: reload }
              : undefined
          }
          filteredEmpty={{
            active: filtered,
            onClear: () => {
              search.setValue("");
              setType("all");
            },
          }}
          onRowClick={setSelected}
          rowName={(item) => contentName(item, t)}
          renderMobileRow={(item) => (
            <MobileLinkRow title={contentName(item, t)} onOpen={() => setSelected(item)}>
              <span>{t(CONTENT_TYPE_LABELS[item.type])}</span>
              {(["missing", "outdated"] as const).map(
                (state) =>
                  count(item, state) > 0 && (
                    <span key={state} className="tabular-nums">
                      {t(state === "missing" ? "translationMissing" : "translationOutdated")}:{" "}
                      {languagesIn(item, state)}
                    </span>
                  ),
              )}
            </MobileLinkRow>
          )}
          empty={{ title: t("noPendingTranslations"), art: "document" }}
        />
      </div>
      {subject && (
        <TranslationReview
          key={review.key}
          open={review.open}
          onOpenChange={(open) => !open && setSelected(null)}
          title={contentName(subject, t)}
          texts={subject.texts.map((text) => ({
            key: text.field,
            label: t(contentFieldLabel(text.field)),
            values: text.values,
            detectSource: subject.detectSource,
          }))}
          states={new Map(subject.texts.map((text: ContentText) => [text.field, text]))}
          canSuggest={available}
          wholeLanguages={subject.completeLanguages}
          onApprove={async (approved) => {
            try {
              await translationsApi.approve({
                type: subject.type,
                id: subject.id,
                changes: approved.map(({ key, text, ...change }) => ({
                  ...change,
                  field: key,
                  targetText: text,
                })),
              });
            } finally {
              refresh();
            }
          }}
        />
      )}
    </PageLayout>
  );
}
