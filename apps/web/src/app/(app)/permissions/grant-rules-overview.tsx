"use client";

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { LightningIcon } from "@phosphor-icons/react/dist/csr/Lightning";
import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { Modal } from "@/components/common/modal";
import { Spinner } from "@/components/common/spinner";
import { StatusBadge } from "@/components/common/status-badge";
import { Input } from "@/components/ui/input";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { grantRulesKey } from "@/lib/permissions-resources";
import { normalizeSearchText } from "@/lib/search-text";
import { toast } from "@/lib/toast";
import type { RoleGrantRule } from "@/lib/types";
import { ruleTriggerLabel } from "./helpers";

/**
 * Read-only, cross-role audit view of every role_grant_rules row (H8
 * verification round). Rule creation/editing lives exclusively in the
 * per-role "Grant rules" tab now (`grant-rules-panel.tsx`, mounted on
 * `RoleEditor`, scoped to one role) — a flat unscoped list referencing roles
 * by id was the thing the prior round's UX review flagged as bolted-on. This
 * component keeps only what a per-role view structurally can't answer
 * ("every automatic rule in the system, regardless of role") and drops the
 * standalone create/edit/delete/enable-toggle UI entirely: opened from a
 * plain button next to Trash/New role rather than as an equal-weight sibling
 * tab to the role browser, since it's an occasional audit lookup, not a
 * primary workflow.
 *
 * Each row is clickable (H8 follow-up): a rule is owned/edited by its
 * `roleId`'s own "Grant rules" tab, so `onSelectRule` hands the clicked
 * rule's roleId back to the caller (`page.tsx`), which already has a
 * role-selection mechanism (the `?role=` URL param) — this modal just
 * navigates there and closes itself, it doesn't own routing.
 */
export function GrantRulesOverviewModal({
  open,
  onOpenChange,
  onSelectRule,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the clicked rule so the caller can navigate to its owning role's Grant Rules tab. */
  onSelectRule: (rule: RoleGrantRule) => void;
}) {
  const { t } = useLocale();
  const {
    data: rules,
    loading,
    error,
    reload,
  } = useServerResource(
    grantRulesKey(),
    (signal) => api.get<RoleGrantRule[]>("/api/role-grant-rules", { signal }),
    { enabled: open },
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], reload, {
    enabled: open,
  });
  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], reload, {
    enabled: open,
  });
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open && error) {
      toast.error(apiErrorText(error, t, t("couldNotLoadGrantRules")), t("toastGrantRules"));
    }
  }, [open, error, t]);

  const filtered = useMemo(() => {
    const needle = normalizeSearchText(query);
    if (!needle) return rules ?? [];
    return (rules ?? []).filter((rule) =>
      normalizeSearchText(
        [rule.roleName, rule.enterpriseName ?? "", ruleTriggerLabel(rule, t)].join(" "),
      ).includes(needle),
    );
  }, [rules, query, t]);

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      icon={LightningIcon}
      title={t("allGrantRulesTitle")}
      size="lg"
    >
      <div className="space-y-4">
        <div className="relative">
          <MagnifyingGlassIcon
            aria-hidden="true"
            className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("allGrantRulesSearchPlaceholder")}
            aria-label={t("allGrantRulesSearchPlaceholder")}
            className="pl-8"
          />
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Spinner className="size-6" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState title={t("noGrantRulesYetTitle")} />
        ) : (
          <ul className="divide-border max-h-[60vh] divide-y overflow-y-auto rounded-md border">
            {filtered.map((rule) => (
              <li key={rule.id}>
                <button
                  type="button"
                  onClick={() => onSelectRule(rule)}
                  className="button-interaction hover:bg-muted/50 flex w-full flex-wrap items-center justify-between gap-3 p-3 text-left"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{ruleTriggerLabel(rule, t)}</p>
                    <p className="text-muted-foreground truncate text-xs">
                      {t(rule.action === "grant" ? "grantActionGrant" : "grantActionRevoke")} ·{" "}
                      {rule.roleName}
                      {rule.enterpriseName ? ` · ${rule.enterpriseName}` : ""}
                    </p>
                  </div>
                  <StatusBadge tone={rule.enabled ? "success" : "neutral"}>
                    {t(rule.enabled ? "grantRuleEnabledLabel" : "grantRuleDisabledLabel")}
                  </StatusBadge>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
