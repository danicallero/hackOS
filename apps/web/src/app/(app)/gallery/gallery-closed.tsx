"use client";

import { EmptyState } from "@/components/common/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { useLocale } from "@/lib/i18n";
import { mayNeedPlace } from "@/lib/next-steps";
import { useSessionContext } from "@/lib/session";

/** H18, H19 */
export function GalleryClosed({ title }: { title: string }) {
  const { t } = useLocale();
  const needsPlace = mayNeedPlace(useSessionContext().me);
  return (
    <EmptyState
      art="folder"
      title={title}
      description={needsPlace ? t("galleryNeedsPlace") : undefined}
      action={
        needsPlace ? (
          <LinkButton variant="outline" href="/my-applications">
            {t("myApplications")}
          </LinkButton>
        ) : undefined
      }
    />
  );
}
