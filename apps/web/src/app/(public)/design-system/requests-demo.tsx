"use client";

import { intlLocales } from "@hackos/shared/intl";
import { type ReactNode, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { KeyFacts } from "@/components/common/record-layout";
import { SplitView, SplitViewHeader, SplitViewItem } from "@/components/common/split-view";
import { Button } from "@/components/ui/button";
import { useHeldList } from "@/hooks/use-held-list";
import { useLocale } from "@/lib/i18n";
import { matchesSearch } from "@/lib/search-text";
import type { SampleRequest } from "./samples";

function useAge(request: SampleRequest) {
  const { language } = useLocale();
  return new Intl.RelativeTimeFormat(intlLocales(language), {
    numeric: "auto",
    style: "short",
  }).format(-request.minutesAgo, "minute");
}

export function RequestItem({
  request,
  status,
  meta = request.author,
}: {
  request: SampleRequest;
  status?: ReactNode;
  meta?: ReactNode;
}) {
  return <SplitViewItem title={request.title} status={status} meta={meta} time={useAge(request)} />;
}

export function RequestHeader({
  request,
  actions,
}: {
  request: SampleRequest;
  actions?: ReactNode;
}) {
  return (
    <SplitViewHeader
      headingLevel={3}
      title={request.title}
      facts={
        <KeyFacts>
          <span key="author">{request.author}</span>
          <span key="topic">{request.topic}</span>
          <span key="age" className="tabular-nums">
            {useAge(request)}
          </span>
        </KeyFacts>
      }
      actions={actions}
    />
  );
}

/** The sample help requests as a list beside their detail. */
export function RequestsDemo({
  storageKey,
  source,
  open = source,
  status,
  actions,
}: {
  storageKey: string;
  source: readonly SampleRequest[];
  /** Those the list shows; the one being read stays until the reader leaves it. */
  open?: readonly SampleRequest[];
  status: (request: SampleRequest) => ReactNode;
  actions: (request: SampleRequest, hold: () => void) => ReactNode;
}) {
  const { t } = useLocale();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const found = open.filter((request) =>
    matchesSearch(`${request.title} ${request.author} ${request.topic}`, query),
  );
  const held = useHeldList(found, (request) => request.id, {
    scope: query,
    source,
    reading: selected,
  });
  return (
    <SplitView
      label={t("designSystemSampleRequests")}
      storageKey={storageKey}
      items={held.items}
      getKey={(request) => request.id}
      selectedKey={selected}
      onSelectedKeyChange={setSelected}
      toolbar={
        <ListToolbar
          search={{
            label: t("designSystemSampleSearchRequests"),
            value: query,
            onValueChange: setQuery,
          }}
        />
      }
      empty={
        query.trim() ? (
          <EmptyState
            art="search"
            title={t("noResultsLabel")}
            action={
              <Button variant="outline" onClick={() => setQuery("")}>
                {t("clearSearch")}
              </Button>
            }
          />
        ) : (
          <EmptyState art="inbox" title={t("designSystemSampleInboxEmpty")} />
        )
      }
      renderItem={(request) => <RequestItem request={request} status={status(request)} />}
      renderDetail={(request) => (
        <div className="space-y-(--space-within-section)">
          <RequestHeader request={request} actions={actions(request, () => held.hold(request))} />
          <p className="max-w-prose text-sm text-pretty">{request.body}</p>
        </div>
      )}
    />
  );
}
