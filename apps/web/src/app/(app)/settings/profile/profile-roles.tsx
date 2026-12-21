"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EmptyState } from "@/components/common/empty-state";
import { capabilityGroups, capabilityTitle } from "@/lib/capability-presentation";
import { useLocale } from "@/lib/i18n";
import type { Me } from "@/lib/types";

/** H8: the assigned roles and the capabilities they grant, read-only. */
export function ProfileRoles({ me }: { me: Me }) {
  const { t } = useLocale();
  const visibleRoleId = me.roles.find((role) => role.isVisible)?.id;
  const hasAllCapabilities = me.capabilities.includes(CAPABILITIES.ADMIN_ALL);
  const effectiveSet = new Set<string>(me.capabilities);
  const heldGroups = capabilityGroups()
    .map((group) => ({
      ...group,
      capabilities: group.capabilities.filter(
        (capability) => capability !== CAPABILITIES.ADMIN_ALL && effectiveSet.has(capability),
      ),
    }))
    .filter((group) => group.capabilities.length > 0);

  return (
    <div className="@container space-y-(--page-section-gap)">
      <section className="space-y-2">
        <h3 className="type-label text-muted-foreground">{t("assignedRoles")}</h3>
        <ul className="flex flex-wrap gap-x-(--page-section-gap) gap-y-1 text-sm">
          {me.roles.map((role) => (
            <li key={role.id} className="flex min-w-0 items-baseline gap-2">
              <span className="min-w-0 wrap-anywhere font-medium">{role.name}</span>
              {role.id === visibleRoleId && (
                <span className="text-muted-foreground text-xs">{t("visibleRole")}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-3">
        <h3 className="type-label text-muted-foreground">{t("effectiveCapabilities")}</h3>
        {hasAllCapabilities ? (
          <p className="text-sm">{capabilityTitle(CAPABILITIES.ADMIN_ALL, t)}</p>
        ) : heldGroups.length === 0 ? (
          <EmptyState art="shield" inline title={t("noCapabilities")} />
        ) : (
          <dl className="grid gap-x-(--page-section-gap) gap-y-4 @xl:grid-cols-2">
            {heldGroups.map((group) => (
              <div key={group.label} className="min-w-0 space-y-0.5">
                <dt className="type-label">{t(group.label)}</dt>
                <dd>
                  <ul className="text-muted-foreground space-y-0.5 text-sm text-pretty">
                    {group.capabilities.map((capability) => (
                      <li key={capability}>{capabilityTitle(capability, t)}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </div>
  );
}
