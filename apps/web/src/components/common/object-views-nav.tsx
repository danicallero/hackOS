"use client";

import { SectionNavigation } from "@/components/common/section-navigation";
import { useLocale } from "@/lib/i18n";
import { allowedViews, type ObjectView } from "@/lib/object-views";
import { useSessionContext } from "@/lib/session";

/** The views of one object's list the caller may open; one view needs no switcher. */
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
    <SectionNavigation
      label={label}
      items={allowed.map((item) => ({
        href: item.href,
        label: t(item.title),
        current: item.id === current,
      }))}
    />
  );
}
