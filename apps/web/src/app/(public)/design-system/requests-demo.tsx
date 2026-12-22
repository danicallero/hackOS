"use client";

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
  const { t, language } = useLocale();
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const ago = new Intl.RelativeTimeFormat(language, { numeric: "auto", style: "short" });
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
      renderItem={(request) => (
        <SplitViewItem
          title={request.title}
          status={status(request)}
          meta={request.author}
          time={ago.format(-request.minutesAgo, "minute")}
        />
      )}
      renderDetail={(request) => (
        <div className="space-y-(--page-section-gap)">
          <SplitViewHeader
            headingLevel={3}
            title={request.title}
            facts={
              <KeyFacts>
                <span key="author">{request.author}</span>
                <span key="topic">{request.topic}</span>
                <span key="age" className="tabular-nums">
                  {ago.format(-request.minutesAgo, "minute")}
                </span>
              </KeyFacts>
            }
            actions={actions(request, () => held.hold(request))}
          />
          <p className="max-w-prose text-sm text-pretty">{request.body}</p>
        </div>
      )}
    />
  );
}
