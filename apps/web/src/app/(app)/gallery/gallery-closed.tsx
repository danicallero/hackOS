"use client";

import Link from "next/link";
import { EmptyState } from "@/components/common/empty-state";
import { mayNeedPlace } from "@/components/home/next-steps";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/** H18/H19: a gallery with nothing to browse yet, and what a person without a place can do instead. */
export function GalleryClosed({ title }: { title: string }) {
  const { t } = useLocale();
  const needsPlace = mayNeedPlace(useSessionContext().me);
  return (
    <EmptyState
      art="shop"
      title={title}
      description={needsPlace ? t("galleryNeedsPlace") : undefined}
      action={
        needsPlace ? (
          <Button asChild variant="outline">
            <Link href="/my-applications">{t("myApplications")}</Link>
          </Button>
        ) : undefined
      }
    />
  );
}
