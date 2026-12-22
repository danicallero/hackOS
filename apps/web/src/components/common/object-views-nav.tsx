"use client";

import { UnderlineNav } from "@/components/common/underline-nav";
import { useLocale } from "@/lib/i18n";
import { allowedViews, type ObjectView } from "@/lib/object-views";
import { useSessionContext } from "@/lib/session";

/** One permitted view needs no switcher. */
export function ObjectViewsNav({
  views,
  current,
  label,
}: {
  views: readonly ObjectView[];
  current: string;
  label: string;
}) {
  const { t } = useLocale();
  const { canAny } = useSessionContext();
  const allowed = allowedViews(views, canAny);
  if (allowed.length < 2) return null;
  return (
    <UnderlineNav
      label={label}
      items={allowed.map((item) => ({
        href: item.href,
        label: t(item.title),
        current: item.id === current,
      }))}
    />
  );
}
