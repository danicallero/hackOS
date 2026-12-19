"use client";

import { ClockCounterClockwiseIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { IconButton } from "@/components/common/icon-button";
import {
  type VersionHistoryEntry,
  VersionHistoryPanel,
} from "@/components/common/version-history-panel";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";

interface MerchVersion {
  id: number;
  merchId: number;
  enterpriseId: number;
  action: "created" | "updated" | "deleted";
  snapshot: { item: string; location: "totebag" | "stand"; observations: string };
  previousSnapshot: { item: string; location: "totebag" | "stand"; observations: string } | null;
  createdAt: string;
  name: string | null;
  surname: string | null;
  restorable: boolean;
}

type HistoryData = { versions: MerchVersion[]; total: number };
const PAGE_SIZE = 50;

export function MerchVersionHistory({
  onRestored,
  defaultOpen = false,
}: {
  onRestored: () => Promise<void>;
  /** Opened by a link to the company's merchandising history (H74). */
  defaultOpen?: boolean;
}) {
  const { t } = useLocale();
  const [versions, setVersions] = useState<MerchVersion[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async (offset = 0, append = false) => {
    setError(null);
    if (append) setLoadingMore(true);
    else setPending(true);
    try {
      const page = await api.get<HistoryData>(
        `/api/sponsor-merch/versions?limit=${PAGE_SIZE}&offset=${offset}`,
      );
      setVersions((current) =>
        append && current ? [...current, ...page.versions] : page.versions,
      );
      setTotal(page.total);
    } catch (reason) {
      setError(reason);
    } finally {
      setPending(false);
      setLoadingMore(false);
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only the opening link loads it unasked.
  useEffect(() => {
    if (defaultOpen) void load();
  }, []);

  const entries = useMemo<VersionHistoryEntry[] | null>(() => {
    if (!versions) return null;
    return versions.map((version) => {
      const prev = version.previousSnapshot;
      const changes = prev
        ? [
            ...(version.snapshot.item !== prev.item
              ? [{ field: t("merchItem"), before: prev.item, after: version.snapshot.item }]
              : []),
            ...(version.snapshot.location !== prev.location
              ? [
                  {
                    field: t("merchLocation"),
                    before: t(prev.location === "stand" ? "merchStand" : "merchTotebag"),
                    after: t(version.snapshot.location === "stand" ? "merchStand" : "merchTotebag"),
                  },
                ]
              : []),
            ...(version.snapshot.observations !== prev.observations
              ? [
                  {
                    field: t("merchObservations"),
                    before: prev.observations,
                    after: version.snapshot.observations,
                  },
                ]
              : []),
          ]
        : [
            { field: t("merchItem"), before: null, after: version.snapshot.item },
            {
              field: t("merchLocation"),
              before: null,
              after: t(version.snapshot.location === "stand" ? "merchStand" : "merchTotebag"),
            },
            { field: t("merchObservations"), before: null, after: version.snapshot.observations },
          ];
      return {
        id: version.id,
        title: version.snapshot.item,
        createdAt: version.createdAt,
        author: [version.name, version.surname].filter(Boolean).join(" ").trim() || null,
        initial: version.action === "created" && !prev,
        restorable: version.restorable,
        note:
          version.action === "deleted"
            ? t("merchHistoryDeleted")
            : version.action === "created" && prev
              ? t("merchHistoryRestored")
              : undefined,
        changes,
      };
    });
  }, [t, versions]);

  return (
    <VersionHistoryPanel
      entries={entries}
      loading={pending && versions === null}
      error={error ? apiErrorText(error, t, t("couldNotLoadVersions")) : undefined}
      onRetry={() => void load()}
      onLoadMore={
        versions && versions.length < total ? () => void load(versions.length, true) : undefined
      }
      loadingMore={loadingMore}
      description={t("restoreMerchVersionDesc")}
      recordName={t("sponsorMerch")}
      defaultOpen={defaultOpen}
      trigger={
        <IconButton label={t("versionHistory")} variant="outline" onClick={() => void load()}>
          <ClockCounterClockwiseIcon aria-hidden="true" />
        </IconButton>
      }
      onRestore={async (entry, idempotencyKey) => {
        const version = versions?.find((item) => item.id === entry.id);
        if (!version) throw new Error(t("couldNotRestoreVersion"));
        try {
          await api.post(
            `/api/enterprises/${version.enterpriseId}/merch/${version.merchId}/versions/${version.id}/restore`,
            {},
            { headers: { "Idempotency-Key": idempotencyKey } },
          );
          await Promise.all([load(), onRestored()]);
        } catch (reason) {
          throw new Error(apiErrorText(reason, t, t("couldNotRestoreVersion")));
        }
      }}
    />
  );
}
