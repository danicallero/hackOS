"use client";

import type { Language } from "@hackos/shared/locale";
import { EmptyState } from "@/components/common/empty-state";
import { Button } from "@/components/ui/button";
import { languageName, useLocale } from "@/lib/i18n";

/** A language nobody has written, to start from another one or from nothing. */
export function MissingLanguage({
  title,
  description,
  written,
  canAdd,
  onAdd,
}: {
  title: string;
  description?: string;
  written: readonly Language[];
  canAdd: boolean;
  onAdd: (copiedFrom?: Language) => void;
}) {
  const { t } = useLocale();
  return (
    <EmptyState
      inline
      art="document"
      title={title}
      description={description}
      action={
        canAdd && (
          <div className="flex flex-wrap justify-center gap-2">
            {written.map((other) => (
              <Button key={other} type="button" variant="outline" onClick={() => onAdd(other)}>
                {t("campaignPieceCopyLanguage", { language: languageName(other) })}
              </Button>
            ))}
            <Button type="button" variant="outline" onClick={() => onAdd()}>
              {t("campaignPieceBlankLanguage")}
            </Button>
          </div>
        )
      }
    />
  );
}
