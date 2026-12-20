"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { SearchField } from "@/components/common/search-field";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { grantRulesKey } from "@/lib/permissions-resources";
import { normalizeSearchText } from "@/lib/search-text";
import type { RoleGrantRule } from "@/lib/types";
import { ruleTriggerLabel } from "./helpers";

/**
 * H8: every automatic rule in the system, whatever its role, read-only. A
 * rule is edited in its own role's Rules view, which each row opens.
 */
export function GrantRulesOverview() {
  const { t } = useLocale();
  const {
    data: rules,
    loading,
    error,
    reload,
  } = useServerResource(grantRulesKey(), (signal) =>
    api.get<RoleGrantRule[]>("/api/role-grant-rules", { signal }),
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], reload);
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], reload);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const needle = normalizeSearchText(query);
    if (!needle) return rules ?? [];
    return (rules ?? []).filter((rule) =>
      normalizeSearchText(
        [rule.roleName, rule.enterpriseName ?? "", ruleTriggerLabel(rule, t)].join(" "),
      ).includes(needle),
    );
  }, [rules, query, t]);

  if (error)
    return (
      <ContextualError
        message={apiErrorText(error, t, t("couldNotLoadGrantRules"))}
        onRetry={() => void reload()}
      />
    );

  return (
    <div className="space-y-3">
      <div className="max-w-100">
        <SearchField
          label={t("allGrantRulesSearchPlaceholder")}
          value={query}
          onValueChange={setQuery}
        />
      </div>
      {loading ? (
        <SkeletonRegion>
          <SkeletonRows rows={4} meta framed />
        </SkeletonRegion>
      ) : filtered.length === 0 ? (
        <EmptyState art="shield" inline title={t("noGrantRulesYetTitle")} />
      ) : (
        <ul className="divide-border/60 divide-y border-y">
          {filtered.map((rule) => (
            <li key={rule.id}>
              <Link
                href={`/permissions/${rule.roleId}?tab=grantRules`}
                className="row-link hover:bg-muted/50 flex min-h-14 items-center justify-between gap-3 py-2 pl-1 pr-2 outline-none"
              >
                <span className="min-w-0">
                  <span className="block type-label text-pretty">{ruleTriggerLabel(rule, t)}</span>
                  <span className="text-muted-foreground block text-xs text-pretty">
                    {t(rule.action === "grant" ? "grantActionGrant" : "grantActionRevoke")}{" "}
                    {[rule.roleName, rule.enterpriseName].filter(Boolean).join(", ")}
                  </span>
                </span>
                {!rule.enabled && (
                  <StatusBadge tone="neutral">{t("grantRuleDisabledLabel")}</StatusBadge>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
